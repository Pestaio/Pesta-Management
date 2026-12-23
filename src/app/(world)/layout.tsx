import { cookies } from "next/headers";
import { Archivo, Baloo_2, IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { districtCss } from "@/lib/world/palette";
import "@/components/world/world.css";
import "@/components/world/kit/kit.css";

const baloo = Baloo_2({ variable: "--w-font-play", subsets: ["latin"], weight: ["600", "800"] });
const archivo = Archivo({ variable: "--w-font-head", subsets: ["latin"], weight: ["600", "700"] });
const plexSans = IBM_Plex_Sans({ variable: "--w-font-text", subsets: ["latin"], weight: ["400", "500", "600"] });
const plexMono = IBM_Plex_Mono({ variable: "--w-font-num", subsets: ["latin"], weight: ["400", "500"] });

const DISTRICT_CSS = districtCss();

export default async function WorldLayout({ children }: { children: React.ReactNode }) {
  const t = (await cookies()).get("w-theme")?.value;
  const theme = t === "light" || t === "dark" ? t : "auto";
  return (
    <div className={`world ${baloo.variable} ${archivo.variable} ${plexSans.variable} ${plexMono.variable}`} data-theme={theme}>
      <style>{DISTRICT_CSS}</style>
      {children}
    </div>
  );
}
