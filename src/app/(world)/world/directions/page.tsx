import { Feed, Hud } from "@/components/world/directions/sketch-kit";
import { SceneBoard } from "@/components/world/directions/scene-board";
import { SceneMap } from "@/components/world/directions/scene-map";
import { SceneStreet } from "@/components/world/directions/scene-street";
import "@/components/world/directions/sketch.css";

export const metadata = { title: "Directions · Pesta World", robots: { index: false } };

const DIRECTIONS = [
  {
    key: "a",
    name: "A. Board Town",
    scene: <SceneBoard />,
    look: "A 3/4 isometric board. Districts are parcels, buildings are blocks with windows on two faces.",
    good: "Feels most like a board game. Size and height read at a glance.",
    cost: "Most drawing per building. Needs strong level of detail at 760 buildings. Windows are small on a phone.",
  },
  {
    key: "b",
    name: "B. Picture Map",
    scene: <SceneMap />,
    look: "Flat top-down map. Each building is a roof tile, each home is one small square on it.",
    good: "Lightest to draw and the easiest to scale. Zoomed out, a district is one block with totals.",
    cost: "Less depth. Building size shows as tile size, not height.",
  },
  {
    key: "c",
    name: "C. Street Rows",
    scene: <SceneStreet />,
    look: "Front view, like a pop-up book. Each landlord is a street. Scroll down through streets, swipe along one.",
    good: "Windows are big and clear. Natural on a phone and close to the list view.",
    cost: "No single overview of the whole town. Long streets need horizontal scrolling.",
  },
];

export default async function DirectionsPage({ searchParams }: { searchParams: Promise<{ theme?: string; only?: string }> }) {
  const { theme, only } = await searchParams;
  const shown = DIRECTIONS.filter((d) => !only || d.key === only);
  return (
    <main className="sk-page" data-theme={theme === "dark" ? "dark" : undefined}>
      {!only && (
        <header className="sk-intro">
          <h1 className="w-play">Pesta World: pick a direction</h1>
          <p>Three sketches of one PM&apos;s town. Sketches only: shapes and labels, no portfolio numbers. Pick one and I build step 3 in it.</p>
          <ul className="sk-legend">
            <li><i style={{ background: "var(--w-lit)" }} /> Occupied</li>
            <li><i style={{ background: "var(--w-dark)" }} /> Vacant, for rent</li>
            <li><i style={{ background: "var(--w-dark)", boxShadow: "inset 0 -3px 0 var(--w-gold)" }} /> Moving in</li>
            <li><i style={{ background: "#9b7b55" }} /> Down</li>
            <li><i style={{ background: "var(--w-wo-progress)", borderRadius: 99 }} /> Worker</li>
            <li><i style={{ background: "var(--w-crit)", borderRadius: 99 }} /> Emergency</li>
            <li><i style={{ background: "var(--w-gold)", borderRadius: 99 }} /> Rent coins</li>
          </ul>
        </header>
      )}
      <div className="sk-grid">
        {shown.map((d) => (
          <section key={d.key} className="sk-col">
            <div className="sk-phone">
              <Hud title={d.name} />
              {d.scene}
              <Feed />
            </div>
            {!only && (
              <div className="sk-notes">
                <h2 className="w-head">{d.name}</h2>
                <p>{d.look}</p>
                <p><b>Good:</b> {d.good}</p>
                <p><b>Cost:</b> {d.cost}</p>
              </div>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
