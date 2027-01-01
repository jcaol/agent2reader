/** The smallest things that are what they say, made here. */
const bytes = (text: string, pad = 80) => Uint8Array.from([...text.padEnd(pad, "\0")].map((c) => c.charCodeAt(0)));
/** One red pixel, and a real picture: a browser draws it. */
export const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"), (c) => c.charCodeAt(0));
export const JPEG = bytes("\xff\xd8\xff\xe0\0\x10JFIF");
export const GIF = bytes("GIF89a\x01\0\x01\0");
export const WEBP = bytes("RIFF\x1a\0\0\0WEBPVP8L");
export const AVIF = bytes("\0\0\0\x1cftypmif1\0\0\0\0mif1avif");
export const PDF = bytes("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
export const ZIP = bytes("PK\x03\x04\x14\0");
