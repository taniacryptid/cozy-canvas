import { useState } from "react";
import { GUIDE, SOURCES } from "../lib/guide";
import Credits from "./Credits";

export default function GuidePanel() {
  const [section, setSection] = useState(GUIDE[0].id);
  const active = GUIDE.find((s) => s.id === section);
  return (
    <div className="panel guide">
      <div className="guide-tabs">
        {GUIDE.map((s) => (
          <button key={s.id} className={s.id === section ? "on" : ""} onClick={() => setSection(s.id)}>{s.label}</button>
        ))}
        <button className={section === "credits" ? "on" : ""} onClick={() => setSection("credits")}>Credits</button>
      </div>
      {active ? (
        <ul className="tips">
          {active.tips.map((t) => (
            <li key={t.title}>
              <h4>{t.title}</h4>
              <p>{t.body}</p>
              <span className="tip-src">
                Learn more:{" "}
                {(t.source === "derek" || t.source === "both") && <a href={SOURCES.derek.url} target="_blank" rel="noreferrer">Derek Yu</a>}
                {t.source === "both" && " · "}
                {(t.source === "saint11" || t.source === "both") && <a href={SOURCES.saint11.url} target="_blank" rel="noreferrer">saint11</a>}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Credits compact />
      )}
    </div>
  );
}
