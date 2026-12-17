import { Archivo, Baloo_2, IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "@/components/world/world.css";

const baloo = Baloo_2({ variable: "--w-font-play", subsets: ["latin"], weight: ["600", "800"] });
const archivo = Archivo({ variable: "--w-font-head", subsets: ["latin"], weight: ["600", "700"] });
const plexSans = IBM_Plex_Sans({ variable: "--w-font-text", subsets: ["latin"], weight: ["400", "500", "600"] });
const plexMono = IBM_Plex_Mono({ variable: "--w-font-num", subsets: ["latin"], weight: ["400", "500"] });

export default function WorldLayout({ children }: { children: React.ReactNode }) {
  return <div className={`world ${baloo.variable} ${archivo.variable} ${plexSans.variable} ${plexMono.variable}`}>{children}</div>;
}
