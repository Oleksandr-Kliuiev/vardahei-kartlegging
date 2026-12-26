// The names of the modifier keys on the machine it is read on.
export const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const ALT = MAC ? '⌥' : 'Alt+';
export const CMD = MAC ? '⌘' : 'Ctrl+';
export const SKIFT = MAC ? '⇧' : 'Skift+';
