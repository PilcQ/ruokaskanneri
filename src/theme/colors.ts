/** High-contrast palette for reading under store lighting. White text on all light colours passes WCAG AA for large text. */
export const C = {
  red: '#B71C1C',
  redSoft: '#FFCDD2',
  orange: '#C43E00',
  orangeSoft: '#FFE0B2',
  /** Orange text on orangeSoft (5.4:1). */
  orangeText: '#A33400',
  green: '#1B5E20',
  greenSoft: '#C8E6C9',
  grey: '#455A64',
  greySoft: '#ECEFF1',
  text: '#111111',
  textMuted: '#4A4A4A',
  bg: '#FFFFFF',
  surface: '#F4F5F7',
  border: '#D0D4DA',
  primary: '#0B4F9C',
  /** "Vain sinulle / Vain ryhmässä" badge: not yet approved user data. Violet, so it never reads as a traffic light (8.5:1). */
  scope: '#4527A0',
  scopeSoft: '#EDE7F6',
} as const;

export const LIGHT_COLORS = {
  RED: C.red,
  ORANGE: C.orange,
  GREEN: C.green,
  GREY: C.grey,
} as const;
