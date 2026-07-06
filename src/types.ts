export interface SlideModel {
  title: string;
  width: number;  // HTML slide width in px
  height: number; // HTML slide height in px
  elements: SlideElement[];
}

export type SlideElementType = 'shape' | 'text' | 'table' | 'image';

export interface BorderStyle {
  color: string;
  width: number;  // in px
  style: string;  // e.g., 'solid', 'dashed'
}

export interface TextStyle {
  color: string;
  fontSize: number;    // in px
  fontFamily: string;
  fontWeight: string;  // e.g., 'normal', 'bold', '700'
  textAlign: 'left' | 'center' | 'right' | 'justify';
  verticalAlign: 'top' | 'middle' | 'bottom';
  lineHeight: number;
}

export interface TableCell {
  text: string;
  backgroundColor?: string;
  color?: string;
  fontSize?: number; // in px
  fontWeight?: string;
  textAlign?: 'left' | 'center' | 'right';
  colspan?: number;
  rowspan?: number;
}

export interface SlideElement {
  id: string;
  type: SlideElementType;
  tagName: string;
  x: number;      // relative to slide (px)
  y: number;      // relative to slide (px)
  w: number;      // px
  h: number;      // px
  zIndex: number;
  
  // Styling properties
  backgroundColor?: string; // hex or rgba
  border?: BorderStyle;
  borderRadius?: number; // px
  opacity?: number;
  
  // Text specific properties
  text?: string;
  textStyle?: TextStyle;
  
  // Image specific properties
  imagePath?: string; // path to the generated image file (e.g. SVG screenshots)
  
  // Table specific properties
  tableData?: TableCell[][];
}
