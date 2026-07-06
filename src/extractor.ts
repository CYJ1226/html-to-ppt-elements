import { chromium, Browser, Page } from 'playwright';
import * as path from 'path';
import fs from 'fs-extra';
import { SlideModel, SlideElement, SlideElementType, TextStyle, TableCell } from './types.js';

export class LayoutExtractor {
  private browser: Browser | null = null;
  private tempImageDir: string;

  constructor(workspaceDir: string) {
    this.tempImageDir = path.join(workspaceDir, 'temp_images');
    fs.ensureDirSync(this.tempImageDir);
  }

  async start() {
    this.browser = await chromium.launch({ headless: true });
  }

  async stop() {
    if (this.browser) {
      await this.browser.close();
    }
  }

  async extract(htmlFilePath: string, slideIndex: number): Promise<SlideModel> {
    if (!this.browser) {
      throw new Error('Browser is not started. Call start() first.');
    }

    const page = await this.browser.newPage();
    const absoluteHtmlPath = path.resolve(htmlFilePath);
    const fileUrl = `file://${absoluteHtmlPath.replace(/\\/g, '/')}`;

    await page.goto(fileUrl, { waitUntil: 'networkidle' });

    // 1. Get slide viewport container (default .slide-portrait)
    const containerSelector = '.slide-portrait';
    const containerLoc = page.locator(containerSelector);
    let hasContainer = true;
    if (await containerLoc.count() === 0) {
      hasContainer = false;
    }

    // Get slide layout width and height
    const dimensions = await page.evaluate((sel) => {
      const container = document.querySelector(sel) || document.body;
      const rect = container.getBoundingClientRect();
      return {
        width: rect.width || 900,
        height: rect.height || 1260,
      };
    }, containerSelector);

    // Save SVGs as screenshots
    // Find all SVG elements in the page
    const svgLocators = page.locator('svg');
    const svgCount = await svgLocators.count();
    const svgScreenshotPaths: { [key: string]: string } = {};

    for (let i = 0; i < svgCount; i++) {
      const svgEl = svgLocators.nth(i);
      const svgId = `svg_${slideIndex}_${i}`;
      
      // Ensure SVG is visible and has size
      const box = await svgEl.boundingBox();
      if (box && box.width > 0 && box.height > 0) {
        // Tag each SVG element with a unique data attribute to identify it in evaluate
        await svgEl.evaluate((el, id) => {
          el.setAttribute('data-extracted-id', id);
        }, svgId);

        const imgPath = path.join(this.tempImageDir, `${svgId}.png`);
        await svgEl.screenshot({ path: imgPath, omitBackground: true });
        svgScreenshotPaths[svgId] = imgPath;
      }
    }

    // We also need to label all table cells (td/th) inside tables so we don't extract them as individual shapes/texts
    await page.evaluate(() => {
      const tables = document.querySelectorAll('table');
      tables.forEach((table, tableIdx) => {
        table.setAttribute('data-extracted-table-id', `table_${tableIdx}`);
        const cells = table.querySelectorAll('td, th, tr, thead, tbody, col, colgroup');
        cells.forEach((cell) => {
          cell.setAttribute('data-inside-table', 'true');
        });
      });
      // Label elements inside SVG as well so they are ignored
      const svgs = document.querySelectorAll('svg');
      svgs.forEach((svg) => {
        const children = svg.querySelectorAll('*');
        children.forEach((child) => {
          child.setAttribute('data-inside-svg', 'true');
        });
      });
    });

    // 2. Extract DOM elements and styles
    const rawElements = await page.evaluate(({ containerSel, slideIdx }) => {
      const container = document.querySelector(containerSel) as HTMLElement || document.body;
      const containerRect = container.getBoundingClientRect();
      const allElements = container.querySelectorAll('*');
      
      const extracted: any[] = [];
      let elementCounter = 0;

      // Helper function to check if color is transparent
      const isTransparent = (colorStr: string) => {
        if (!colorStr) return true;
        const color = colorStr.toLowerCase().trim();
        return color === 'transparent' || 
               color === 'rgba(0, 0, 0, 0)' || 
               color === 'rgba(0,0,0,0)' ||
               color.endsWith(', 0)');
      };

      // Helper function to check if border is present
      const hasBorder = (style: CSSStyleDeclaration) => {
        const width = parseFloat(style.borderWidth);
        return width > 0 && style.borderStyle !== 'none' && !isTransparent(style.borderColor);
      };

      for (let i = 0; i < allElements.length; i++) {
        const el = allElements[i] as HTMLElement;
        const tagName = el.tagName.toUpperCase();

        // Skip items inside table, svg, or helper elements
        if (el.getAttribute('data-inside-table') === 'true' || el.getAttribute('data-inside-svg') === 'true') {
          continue;
        }

        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
          continue; // skip invisible or zero-size elements
        }

        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
          continue;
        }

        // Relative coordinates to the slide container
        const x = rect.left - containerRect.left;
        const y = rect.top - containerRect.top;
        const w = rect.width;
        const h = rect.height;

        const zIndexStr = style.zIndex;
        const zIndex = zIndexStr === 'auto' ? 0 : parseInt(zIndexStr, 10) || 0;

        const hasBg = !isTransparent(style.backgroundColor);
        const hasBdr = hasBorder(style);
        const hasShadow = style.boxShadow !== 'none' && style.boxShadow !== '';
        
        // 1. Text node extraction
        let textContent = '';
        let hasDirectText = false;

        // Check text content of leaf node or non-empty direct text
        // For text-oriented tags, extract content
        const isTextTag = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SPAN', 'A', 'BUTTON', 'LI'].includes(tagName);
        
        // Extract direct text nodes
        let directText = '';
        for (let j = 0; j < el.childNodes.length; j++) {
          const child = el.childNodes[j];
          if (child.nodeType === Node.TEXT_NODE) {
            directText += child.textContent || '';
          }
        }
        directText = directText.trim();

        if (isTextTag) {
          textContent = el.innerText ? el.innerText.trim() : el.textContent?.trim() || '';
        } else if (directText) {
          textContent = directText;
          hasDirectText = true;
        }

        // Determine SlideElement Type
        let type: SlideElementType | null = null;
        let tableData: TableCell[][] | undefined = undefined;
        let extractedId = '';

        if (tagName === 'TABLE') {
          type = 'table';
          tableData = [];
          
          const rows = el.querySelectorAll('tr');
          rows.forEach((row) => {
            const rowData: TableCell[] = [];
            const cells = row.querySelectorAll('td, th');
            cells.forEach((cell) => {
              const htmlCell = cell as HTMLElement;
              const cellStyle = window.getComputedStyle(htmlCell);
              const cellText = htmlCell.innerText?.trim() || '';
              
              // Get rowspan/colspan
              const colspan = parseInt(htmlCell.getAttribute('colspan') || '1', 10);
              const rowspan = parseInt(htmlCell.getAttribute('rowspan') || '1', 10);

              rowData.push({
                text: cellText,
                backgroundColor: isTransparent(cellStyle.backgroundColor) ? undefined : cellStyle.backgroundColor,
                color: cellStyle.color,
                fontSize: parseFloat(cellStyle.fontSize) || 12,
                fontWeight: cellStyle.fontWeight,
                textAlign: (cellStyle.textAlign as any) || 'left',
                colspan: colspan > 1 ? colspan : undefined,
                rowspan: rowspan > 1 ? rowspan : undefined
              });
            });
            if (rowData.length > 0) {
              tableData?.push(rowData);
            }
          });

        } else if (tagName === 'SVG') {
          type = 'image';
          extractedId = el.getAttribute('data-extracted-id') || '';
        } else if (tagName === 'IMG') {
          type = 'image';
          extractedId = `img_${slideIdx}_${elementCounter++}`;
          el.setAttribute('data-extracted-id', extractedId);
        } else if (isTextTag || directText) {
          if (textContent) {
            type = 'text';
          } else if (hasBg || hasBdr || hasShadow) {
            type = 'shape';
          }
        } else if (hasBg || hasBdr || hasShadow) {
          type = 'shape';
        }

        if (!type) {
          continue; // skip layout-only transparent elements
        }

        // Common styles
        const backgroundColor = hasBg ? style.backgroundColor : undefined;
        let border: any = undefined;
        if (hasBdr) {
          border = {
            color: style.borderColor,
            width: parseFloat(style.borderWidth) || 1,
            style: style.borderStyle
          };
        }
        const borderRadius = parseFloat(style.borderRadius) || undefined;
        const opacity = parseFloat(style.opacity) !== 1 ? parseFloat(style.opacity) : undefined;

        // Text style
        let textStyle: TextStyle | undefined = undefined;
        if (type === 'text' && textContent) {
          textStyle = {
            color: style.color,
            fontSize: parseFloat(style.fontSize) || 14,
            fontFamily: style.fontFamily,
            fontWeight: style.fontWeight,
            textAlign: (style.textAlign as any) || 'left',
            verticalAlign: 'middle', // default
            lineHeight: parseFloat(style.lineHeight) || 1.2
          };
        }

        extracted.push({
          id: extractedId || `${tagName.toLowerCase()}_${slideIdx}_${elementCounter++}`,
          type,
          tagName: tagName.toLowerCase(),
          x, y, w, h,
          zIndex,
          backgroundColor,
          border,
          borderRadius,
          opacity,
          text: textContent || undefined,
          textStyle,
          tableData
        });
      }

      return extracted;
    }, { containerSel: containerSelector, slideIdx: slideIndex });

    // 3. Resolve images and SVGs paths
    const finalElements: SlideElement[] = [];

    for (const rawEl of rawElements) {
      const el = rawEl as SlideElement;
      
      if (el.type === 'image') {
        if (el.tagName === 'svg') {
          // It's an SVG. We already saved the screenshot, so map it.
          const svgId = el.id;
          if (svgScreenshotPaths[svgId]) {
            el.imagePath = svgScreenshotPaths[svgId];
            finalElements.push(el);
          }
        } else if (el.tagName === 'img') {
          // It's an IMG tag. Find the element in Playwright to download/get src
          const imgExtractedId = el.id;
          const imgLoc = page.locator(`img[data-extracted-id="${imgExtractedId}"]`);
          if (await imgLoc.count() > 0) {
            const src = await imgLoc.getAttribute('src');
            if (src) {
              if (src.startsWith('data:image')) {
                // base64 image, save as temporary file
                const base64Data = src.replace(/^data:image\/\w+;base64,/, '');
                const buffer = Buffer.from(base64Data, 'base64');
                const imgPath = path.join(this.tempImageDir, `${imgExtractedId}.png`);
                fs.writeFileSync(imgPath, buffer);
                el.imagePath = imgPath;
                finalElements.push(el);
              } else {
                // local image or relative image. Resolve the path.
                const imgAbsPath = path.resolve(path.dirname(htmlFilePath), src);
                if (fs.existsSync(imgAbsPath)) {
                  el.imagePath = imgAbsPath;
                  finalElements.push(el);
                } else {
                  // Fallback: take a screenshot of the image element
                  const imgPath = path.join(this.tempImageDir, `${imgExtractedId}.png`);
                  await imgLoc.screenshot({ path: imgPath });
                  el.imagePath = imgPath;
                  finalElements.push(el);
                }
              }
            }
          }
        }
      } else {
        finalElements.push(el);
      }
    }

    // Close page
    await page.close();

    return {
      title: path.basename(htmlFilePath, '.html'),
      width: dimensions.width,
      height: dimensions.height,
      elements: finalElements,
    };
  }
}
