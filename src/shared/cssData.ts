export const GLOBAL_KEYWORDS = ['inherit', 'initial', 'unset', 'revert'];

/** getComputedStyle does not enumerate shorthands, so they are added by hand. */
export const SHORTHANDS = [
  'margin', 'padding', 'border', 'border-radius', 'border-width', 'border-style', 'border-color', 'border-top', 'border-right',
  'border-bottom', 'border-left', 'background', 'font', 'flex', 'flex-flow', 'grid', 'grid-area', 'grid-template', 'gap',
  'outline', 'overflow', 'transition', 'animation', 'text-decoration', 'list-style', 'inset', 'place-content', 'place-items',
  'place-self', 'columns', 'mask', 'scroll-margin', 'scroll-padding',
];

export const COLOR_PROPS = new Set([
  'color', 'background-color', 'border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'outline-color', 'text-decoration-color', 'caret-color', 'fill', 'stroke', 'accent-color', 'column-rule-color',
]);
export const COLOR_KEYWORDS = [
  'transparent', 'currentColor', 'black', 'white', 'red', 'green', 'blue', 'yellow', 'orange', 'purple', 'gray', 'silver',
  'navy', 'teal', 'pink', 'brown', 'tomato', 'gold', 'crimson', 'rebeccapurple',
];

const LENGTH_AUTO = ['auto', '0', '100%', 'fit-content', 'min-content', 'max-content'];

export const VALUE_KEYWORDS: Record<string, string[]> = {
  display: ['none', 'block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'contents', 'table', 'flow-root'],
  position: ['static', 'relative', 'absolute', 'fixed', 'sticky'],
  visibility: ['visible', 'hidden', 'collapse'],
  overflow: ['visible', 'hidden', 'scroll', 'auto', 'clip'],
  'overflow-x': ['visible', 'hidden', 'scroll', 'auto', 'clip'],
  'overflow-y': ['visible', 'hidden', 'scroll', 'auto', 'clip'],
  float: ['none', 'left', 'right'],
  clear: ['none', 'left', 'right', 'both'],
  'box-sizing': ['content-box', 'border-box'],
  'text-align': ['left', 'right', 'center', 'justify', 'start', 'end'],
  'text-transform': ['none', 'uppercase', 'lowercase', 'capitalize'],
  'text-decoration': ['none', 'underline', 'line-through', 'overline'],
  'text-overflow': ['clip', 'ellipsis'],
  'white-space': ['normal', 'nowrap', 'pre', 'pre-wrap', 'pre-line', 'break-spaces'],
  'word-break': ['normal', 'break-all', 'keep-all', 'break-word'],
  'font-weight': ['normal', 'bold', 'lighter', 'bolder', '100', '200', '300', '400', '500', '600', '700', '800', '900'],
  'font-style': ['normal', 'italic', 'oblique'],
  'font-family': ['system-ui', 'sans-serif', 'serif', 'monospace', 'Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Courier New'],
  'flex-direction': ['row', 'row-reverse', 'column', 'column-reverse'],
  'flex-wrap': ['nowrap', 'wrap', 'wrap-reverse'],
  'justify-content': ['flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'start', 'end'],
  'align-items': ['stretch', 'flex-start', 'flex-end', 'center', 'baseline', 'start', 'end'],
  'align-self': ['auto', 'stretch', 'flex-start', 'flex-end', 'center', 'baseline'],
  'align-content': ['stretch', 'flex-start', 'flex-end', 'center', 'space-between', 'space-around'],
  cursor: ['auto', 'default', 'pointer', 'text', 'move', 'not-allowed', 'grab', 'grabbing', 'crosshair', 'help', 'wait', 'zoom-in'],
  'pointer-events': ['auto', 'none'],
  'user-select': ['auto', 'none', 'text', 'all'],
  'object-fit': ['fill', 'contain', 'cover', 'none', 'scale-down'],
  'background-repeat': ['repeat', 'no-repeat', 'repeat-x', 'repeat-y'],
  'background-size': ['auto', 'cover', 'contain'],
  'background-position': ['center', 'top', 'bottom', 'left', 'right', '0 0'],
  'border-style': ['none', 'solid', 'dashed', 'dotted', 'double'],
  'list-style-type': ['none', 'disc', 'circle', 'square', 'decimal'],
  'vertical-align': ['baseline', 'top', 'middle', 'bottom', 'text-top', 'text-bottom'],
  'z-index': ['auto', '0', '1', '10', '100', '9999'],
  opacity: ['0', '0.5', '1'],
  width: LENGTH_AUTO, height: LENGTH_AUTO, 'min-width': LENGTH_AUTO, 'max-width': ['none', ...LENGTH_AUTO],
  'min-height': LENGTH_AUTO, 'max-height': ['none', ...LENGTH_AUTO],
  margin: ['0', 'auto', '0 auto'], padding: ['0'], top: LENGTH_AUTO, right: LENGTH_AUTO, bottom: LENGTH_AUTO, left: LENGTH_AUTO,
  'line-height': ['normal', '1', '1.2', '1.5'],
  'font-size': ['small', 'medium', 'large', '12px', '14px', '16px', '1rem', '1em'],
  transition: ['none', 'all 0.3s ease', 'opacity 0.2s ease-in-out'],
  transform: ['none', 'translateX(0)', 'scale(1)', 'rotate(0deg)'],
  filter: ['none', 'blur(4px)', 'grayscale(1)', 'brightness(1.2)'],
  'box-shadow': ['none', '0 2px 8px rgba(0,0,0,.2)'],
  'border-radius': ['0', '4px', '8px', '50%'],
  resize: ['none', 'both', 'horizontal', 'vertical'],
};
