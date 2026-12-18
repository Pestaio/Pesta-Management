import { TryAgain } from "./TryAgain";

export function Missing({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="wm" role="status">
      <h1 className="w-play">{title}</h1>
      <p>{detail}</p>
      <div className="wm-do">
        <TryAgain />
      </div>
    </div>
  );
}
