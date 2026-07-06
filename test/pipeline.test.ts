import { describe, it, expect } from 'vitest';
import { parseColor } from '../src/renderer.js';
import { sortHtmlFiles } from '../src/index.js';

describe('Helper Functions Test', () => {
  describe('parseColor', () => {
    it('should parse hex colors correctly', () => {
      expect(parseColor('#ffffff')).toEqual({ hex: 'FFFFFF' });
      expect(parseColor('#FFF')).toEqual({ hex: 'FFFFFF' });
      expect(parseColor('#1e3a8a')).toEqual({ hex: '1E3A8A' });
    });

    it('should parse rgb colors correctly', () => {
      expect(parseColor('rgb(255, 255, 255)')).toEqual({ hex: 'FFFFFF' });
      expect(parseColor('rgb(30, 58, 138)')).toEqual({ hex: '1E3A8A' });
    });

    it('should parse rgba colors and extract alpha', () => {
      expect(parseColor('rgba(234, 88, 12, 0.2)')).toEqual({ hex: 'EA580C', alpha: 20 });
      expect(parseColor('rgba(255, 255, 255, 1.0)')).toEqual({ hex: 'FFFFFF' });
    });

    it('should return undefined for transparent color', () => {
      expect(parseColor('transparent')).toBeUndefined();
      expect(parseColor('rgba(0, 0, 0, 0)')).toBeUndefined();
    });
  });

  describe('sortHtmlFiles', () => {
    it('should sort slide filenames logically', () => {
      const files = [
        'slide_extracted/3/3-2.html',
        'slide_extracted/2/2-8.html',
        'slide_extracted/2/2-1.html',
        'slide_extracted/3/3-1.html',
        'slide_extracted/10/10-1.html',
        'slide_extracted/2/2-10.html'
      ];
      
      const sorted = sortHtmlFiles(files);
      
      expect(sorted).toEqual([
        'slide_extracted/2/2-1.html',
        'slide_extracted/2/2-8.html',
        'slide_extracted/2/2-10.html',
        'slide_extracted/3/3-1.html',
        'slide_extracted/3/3-2.html',
        'slide_extracted/10/10-1.html'
      ]);
    });
  });
});
