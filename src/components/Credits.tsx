import { SOURCES } from "../lib/guide";

export default function Credits({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "credits compact" : "credits"}>
      <h3>Couldn't be possible without key resources from the community.</h3>
      <p>
        This tool was written by me and how I learn pixel art is thanks to the tutorials from incredible artists in the
        community. This site would not be possible without their resources, so please support their work so we can have
        even more tutorials to help anyone get started with pixel art.
      </p>
      <ul>
        <li>
          <a href={SOURCES.derek.url} target="_blank" rel="noreferrer">{SOURCES.derek.name}</a>
        </li>
        <li>
          <a href={SOURCES.saint11.url} target="_blank" rel="noreferrer">{SOURCES.saint11.name}</a>
        </li>
      </ul>
      <p className="muted">Cozy Canvas is an independent project and is not affiliated with or endorsed by anyone. No artwork, text or code from anyone else has been used to build this site.</p>
    </div>
  );
}
