import { Inter, Poppins } from "next/font/google";
import localFont from "next/font/local";

// Shared by both root layouts (the public site and the admin panel).

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--next-font-inter",
});

const poppins = Poppins({
  weight: ["600", "700"],
  subsets: ["latin"],
  variable: "--next-font-poppins",
});

const roboto = localFont({
  src: "./fonts/roboto-latin-variable.woff2",
  weight: "400 500",
  variable: "--next-font-roboto",
});

/** Classes for <html>: the font CSS variables and full height. */
export const htmlClassName = `h-full ${inter.variable} ${poppins.variable} ${roboto.variable}`;
