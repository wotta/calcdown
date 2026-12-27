// Code in the colors of the palette.
const theme = (name, type, background, text, quiet, accent, string) => ({
  name, type,
  colors: { 'editor.background': background, 'editor.foreground': text },
  tokenColors: [
    { settings: { foreground: text } },
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: quiet } },
    { scope: ['keyword', 'storage', 'entity.name.function', 'support.function', 'entity.name.tag'], settings: { foreground: accent } },
    { scope: ['keyword.operator'], settings: { foreground: text } },
    { scope: ['string', 'constant'], settings: { foreground: string } },
  ],
});
export const codeThemes = [
  theme('calcdown-dark', 'dark', '#263339', '#EBECED', '#A3AEB2', '#EEB480', '#B5DECC'),
  theme('calcdown-light', 'light', '#F5F6F6', '#34454C', '#5C6A70', '#AE5224', '#34454C'),
];
