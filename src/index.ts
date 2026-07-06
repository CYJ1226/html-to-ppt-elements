import * as path from 'path';
import fs from 'fs-extra';
import { LayoutExtractor } from './extractor.js';
import { PPTRenderer } from './renderer.js';
import { SlideModel } from './types.js';

// Helper to find all HTML files recursively in a directory
function findHtmlFiles(dir: string): string[] {
  let results: string[] = [];
  const list = fs.readdirSync(dir);
  list.forEach((file) => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat && stat.isDirectory()) {
      results = results.concat(findHtmlFiles(filePath));
    } else if (filePath.endsWith('.html')) {
      results.push(filePath);
    }
  });
  return results;
}

// Helper to sort html files by slide number (e.g. 2-1.html, 2-2.html, 3-1.html...)
export function sortHtmlFiles(files: string[]): string[] {
  return files.sort((a, b) => {
    const baseA = path.basename(a, '.html');
    const baseB = path.basename(b, '.html');

    const partsA = baseA.split('-');
    const partsB = baseB.split('-');

    const majorA = parseInt(partsA[0], 10) || 0;
    const minorA = parseInt(partsA[1], 10) || 0;

    const majorB = parseInt(partsB[0], 10) || 0;
    const minorB = parseInt(partsB[1], 10) || 0;

    if (majorA !== majorB) {
      return majorA - majorB;
    }
    return minorA - minorB;
  });
}

async function main() {
  const workspaceDir = process.cwd();
  const slideExtractedDir = path.join(workspaceDir, 'slide_extracted');
  const outputPptxPath = path.join(workspaceDir, 'report.pptx');

  console.log(`[Start] Extracting HTML slides from ${slideExtractedDir}...`);

  if (!fs.existsSync(slideExtractedDir)) {
    console.error(`Error: Directory ${slideExtractedDir} does not exist.`);
    process.exit(1);
  }

  // 1. Locate and sort HTML files
  const htmlFiles = findHtmlFiles(slideExtractedDir);
  const sortedHtmlFiles = sortHtmlFiles(htmlFiles);

  console.log(`Found ${sortedHtmlFiles.length} slides to process:`);
  sortedHtmlFiles.forEach((f, i) => {
    console.log(`  [Slide ${i + 1}] ${path.relative(workspaceDir, f)}`);
  });

  // 2. Initialize Extractor
  const extractor = new LayoutExtractor(workspaceDir);
  const slideModels: SlideModel[] = [];

  try {
    await extractor.start();

    // 3. Extract layout for each slide
    for (let i = 0; i < sortedHtmlFiles.length; i++) {
      const filePath = sortedHtmlFiles[i];
      const filename = path.basename(filePath);
      console.log(`\nProcessing Slide ${i + 1}/${sortedHtmlFiles.length}: ${filename}...`);
      
      const start = Date.now();
      const slideModel = await extractor.extract(filePath, i + 1);
      const elapsed = ((Date.now() - start) / 1000).toFixed(2);
      
      console.log(`  -> Extracted ${slideModel.elements.length} elements in ${elapsed}s`);
      slideModels.push(slideModel);
    }
  } catch (error) {
    console.error('Error during extraction phase:', error);
    process.exit(1);
  } finally {
    await extractor.stop();
  }

  // 4. Save intermediate SlideModels JSON (for debugging/spec compliance)
  const jsonPath = path.join(workspaceDir, 'slide_models_debug.json');
  fs.writeJsonSync(jsonPath, slideModels, { spaces: 2 });
  console.log(`\n[Saved] Intermediate SlideModel JSON saved to ${path.relative(workspaceDir, jsonPath)}`);

  // 5. Render PPTX
  console.log(`[Start] Rendering PowerPoint report: ${path.relative(workspaceDir, outputPptxPath)}...`);
  const renderer = new PPTRenderer();
  
  try {
    const start = Date.now();
    await renderer.render(slideModels, outputPptxPath);
    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.log(`[Success] PowerPoint file generated successfully in ${elapsed}s!`);
  } catch (error: any) {
    if (error.code === 'EBUSY') {
      const altPath = path.join(workspaceDir, `report_new.pptx`);
      console.warn(`[Warning] report.pptx is locked by another process (likely PowerPoint). Saving to alternative path: report_new.pptx`);
      try {
        await renderer.render(slideModels, altPath);
        console.log(`[Success] Alternative PowerPoint file generated successfully: report_new.pptx`);
      } catch (altErr) {
        console.error('Failed to save to alternative path:', altErr);
        process.exit(1);
      }
    } else {
      console.error('Error during rendering phase:', error);
      process.exit(1);
    }
  }

  // Clean up temp images directory if desired, or leave for inspect
  console.log('[Done] Pipeline finished.');
}

if (process.env.VITEST === undefined) {
  main().catch((err) => {
    console.error('Fatal execution error:', err);
  });
}
