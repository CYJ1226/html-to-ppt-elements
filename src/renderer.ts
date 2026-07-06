import PptxGenJS from 'pptxgenjs';
import { SlideModel, SlideElement, TextStyle, TableCell } from './types.js';

// Helper: Convert CSS color string to HEX string (without #) and opacity
export function parseColor(cssColor: string | undefined): { hex: string; alpha?: number } | undefined {
  if (!cssColor) return undefined;
  
  const color = cssColor.trim().toLowerCase();
  
  // 1. Transparent
  if (color === 'transparent' || color === 'rgba(0, 0, 0, 0)' || color === 'rgba(0,0,0,0)') {
    return undefined;
  }

  // 2. Hex style: #ffffff or #fff
  if (color.startsWith('#')) {
    let hex = color.substring(1);
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    return { hex: hex.toUpperCase() };
  }

  // 3. rgb(r, g, b) or rgba(r, g, b, a)
  const rgbMatch = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
  if (rgbMatch) {
    const r = parseInt(rgbMatch[1], 10);
    const g = parseInt(rgbMatch[2], 10);
    const b = parseInt(rgbMatch[3], 10);
    const a = rgbMatch[4] !== undefined ? parseFloat(rgbMatch[4]) : 1.0;
    
    const hex = ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    return {
      hex: hex.toUpperCase(),
      alpha: a !== 1.0 ? Math.round(a * 100) : undefined // pptxgenjs uses alpha percentage (0-100)
    };
  }

  // Fallback (for standard colors like 'white', 'black', etc. - though getComputedStyle resolves to rgb)
  return { hex: 'CCCCCC' };
}

export class PPTRenderer {
  private pptx: any;
  private layoutWidth: number;  // inch
  private layoutHeight: number; // inch

  constructor() {
    this.pptx = new (PptxGenJS as any)();
    // Default portrait A4 layout: 8.27 x 11.69 inches
    // We will scale to A4 PORTRAIT
    this.layoutWidth = 8.27;
    this.layoutHeight = 11.69;
    
    this.pptx.defineLayout({
      name: 'A4_PORTRAIT',
      width: this.layoutWidth,
      height: this.layoutHeight
    });
    this.pptx.layout = 'A4_PORTRAIT';
  }

  async render(slides: SlideModel[], outputFilePath: string) {
    for (const slideModel of slides) {
      const slide = this.pptx.addSlide();
      
      // Calculate scale factors
      const scaleX = this.layoutWidth / slideModel.width;
      const scaleY = this.layoutHeight / slideModel.height;
      
      // Sort elements by zIndex to render background shape first
      const sortedElements = [...slideModel.elements].sort((a, b) => a.zIndex - b.zIndex);
      
      for (const el of sortedElements) {
        // Convert coords to inches
        const x = el.x * scaleX;
        const y = el.y * scaleY;
        const w = el.w * scaleX;
        const h = el.h * scaleY;

        // Skip elements that are too small to render in PPT
        if (w <= 0.05 || h <= 0.05) continue;

        try {
          switch (el.type) {
            case 'shape':
              this.renderShape(slide, el, x, y, w, h);
              break;
            case 'text':
              this.renderText(slide, el, x, y, w, h);
              break;
            case 'image':
              this.renderImage(slide, el, x, y, w, h);
              break;
            case 'table':
              this.renderTable(slide, el, x, y, w, h);
              break;
          }
        } catch (err) {
          console.error(`Error rendering element ${el.id} (${el.type}):`, err);
        }
      }
    }

    await this.pptx.writeFile({ fileName: outputFilePath });
  }

  private renderShape(slide: any, el: SlideElement, x: number, y: number, w: number, h: number) {
    const bgColorInfo = parseColor(el.backgroundColor);
    const borderInfo = el.border ? parseColor(el.border.color) : undefined;
    
    // Choose rect or roundRect
    const shapeType = el.borderRadius && el.borderRadius > 0 
      ? this.pptx.ShapeType.roundRect 
      : this.pptx.ShapeType.rect;

    const options: any = {
      x, y, w, h,
      fill: bgColorInfo ? { color: bgColorInfo.hex, alpha: bgColorInfo.alpha } : undefined,
      line: borderInfo ? {
        color: borderInfo.hex,
        width: (el.border!.width * 72) / 96, // px to pt for line width
        dashType: el.border!.style === 'dashed' ? 'dash' : 'solid'
      } : undefined
    };

    slide.addShape(shapeType, options);
  }

  private renderText(slide: any, el: SlideElement, x: number, y: number, w: number, h: number) {
    if (!el.text) return;
    
    const textStyle = el.textStyle || {
      color: 'rgb(0, 0, 0)',
      fontSize: 14,
      fontFamily: 'Arial',
      fontWeight: 'normal',
      textAlign: 'left',
      verticalAlign: 'middle',
      lineHeight: 1.2
    };

    const colorInfo = parseColor(textStyle.color) || { hex: '000000' };
    const bgColorInfo = parseColor(el.backgroundColor);
    const borderInfo = el.border ? parseColor(el.border.color) : undefined;
    
    // Convert fontSize (px to pt)
    // PPT font size points: HTML px * 72 / 96
    let ptSize = Math.round((textStyle.fontSize * 72) / 96);
    if (ptSize < 6) ptSize = 6; // minimum readable font size

    const isBold = textStyle.fontWeight === 'bold' || 
                   textStyle.fontWeight === '700' || 
                   textStyle.fontWeight === '800' || 
                   parseInt(textStyle.fontWeight, 10) >= 600;

    // Map textAlign
    let align: 'left' | 'center' | 'right' | 'justify' = 'left';
    if (textStyle.textAlign === 'center') align = 'center';
    else if (textStyle.textAlign === 'right') align = 'right';
    else if (textStyle.textAlign === 'justify') align = 'justify';

    // Map verticalAlign
    let valign: 'top' | 'middle' | 'bottom' = 'middle';
    if (textStyle.verticalAlign === 'top') valign = 'top';
    else if (textStyle.verticalAlign === 'bottom') valign = 'bottom';

    // PptxGenJS text formatting options
    const options: any = {
      x, y, w, h,
      fontSize: ptSize,
      fontFace: textStyle.fontFamily.split(',')[0].replace(/['"]/g, '').trim(),
      color: colorInfo.hex,
      bold: isBold,
      align,
      valign,
      fill: bgColorInfo ? { color: bgColorInfo.hex, alpha: bgColorInfo.alpha } : undefined,
      line: borderInfo ? {
        color: borderInfo.hex,
        width: (el.border!.width * 72) / 96,
        dashType: el.border!.style === 'dashed' ? 'dash' : 'solid'
      } : undefined,
      margin: [1, 2, 1, 2] // tight margin to fit text
    };

    // If it has borderRadius, we draw a roundRect background first, then overlay text (or use a shape with text)
    // For simplicity, we just use slide.addText with formatting. PptxGenJS supports shapes with text,
    // but slide.addText is more direct. If it has border radius, let's draw the shape behind it.
    if (el.borderRadius && el.borderRadius > 0 && bgColorInfo) {
      // Draw background shape first
      this.renderShape(slide, el, x, y, w, h);
      // Remove fill/line options from text to avoid double border
      options.fill = undefined;
      options.line = undefined;
    }

    slide.addText(el.text, options);
  }

  private renderImage(slide: any, el: SlideElement, x: number, y: number, w: number, h: number) {
    if (!el.imagePath) return;
    
    slide.addImage({
      path: el.imagePath,
      x, y, w, h
    });
  }

  private renderTable(slide: any, el: SlideElement, x: number, y: number, w: number, h: number) {
    if (!el.tableData || el.tableData.length === 0) return;

    const formattedRows: any[] = [];

    // Parse each cell to match pptxgen table format
    for (const row of el.tableData) {
      const formattedRow: any[] = [];
      
      for (const cell of row) {
        const cellColor = parseColor(cell.color) || { hex: '000000' };
        const cellBg = parseColor(cell.backgroundColor);
        
        let ptSize = cell.fontSize ? Math.round((cell.fontSize * 72) / 96) : 10;
        if (ptSize < 6) ptSize = 6;
        
        const isBold = cell.fontWeight === 'bold' || 
                       cell.fontWeight === '700' || 
                       parseInt(cell.fontWeight || '0', 10) >= 600;

        let align: 'left' | 'center' | 'right' = 'left';
        if (cell.textAlign === 'center') align = 'center';
        else if (cell.textAlign === 'right') align = 'right';

        formattedRow.push({
          text: cell.text,
          options: {
            fill: cellBg ? { color: cellBg.hex, alpha: cellBg.alpha } : undefined,
            color: cellColor.hex,
            fontSize: ptSize,
            bold: isBold,
            align,
            valign: 'middle',
            colspan: cell.colspan,
            rowspan: cell.rowspan,
            border: { type: 'solid', color: 'E2E8F0', pt: 1 } // light default borders for table
          }
        });
      }
      formattedRows.push(formattedRow);
    }

    slide.addTable(formattedRows, {
      x, y, w, h
    });
  }
}
