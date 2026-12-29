import { TryAgain } from "./TryAgain";

/** retry: false when trying again cannot help (something must be set up first). */
export function Missing({ title, detail, retry = true }: { title: string; detail: string; retry?: boolean }) {
  return (
    <div className="wm" role="status">
      <h1 className="w-play">{title}</h1>
      <p>{detail}</p>
      {retry && (
        <div className="wm-do">
          <TryAgain />
        </div>
      )}
    </div>
  );
}
