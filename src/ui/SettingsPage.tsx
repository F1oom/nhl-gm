/** Settings: how much of the front office you run yourself, how hard the job is, and your save. */
import { useGm, FRESH_SCOUT_DESK } from "./store.ts";
import { setAutoScouting } from "./scoutingOffice.ts";
import { useNav } from "./nav.ts";
import { PageHead, Seg } from "./kit.tsx";
import { BackupPanel } from "./BackupPanel.tsx";
import InstallPanel from "./InstallPanel.tsx";
import CareersPanel from "./CareersPanel.tsx";
import { useTicker } from "./tickerPref.ts";
import { DIFFICULTY_TEXT, NORMAL_DIFFICULTY, type Difficulty, type Level } from "../engine/difficulty.ts";
import { useGameFull } from "./arenaScreen.ts";
import { usePregame } from "./pregame.ts";
import { useAnthems } from "./anthems.ts";
import SoundSettings from "./SoundSettings.tsx";
import { useTheme } from "./theme.ts";
import { useCaptionPref } from "./captionPref.ts";
import { useVoicePref } from "./commentaryVoice.ts";
import { VoiceVolume } from "./VoiceControl.tsx";

const LEVELS: Level[] = ["easier", "normal", "harder"];

export default function SettingsPage() {
  const auto = useGm((s) => (s.scoutDesk ?? FRESH_SCOUT_DESK).auto);
  const difficulty = useGm((s) => s.difficulty ?? NORMAL_DIFFICULTY);
  const setDifficulty = useGm((s) => s.setDifficulty);
  const go = useNav((s) => s.go), ticker = useTicker(), gameFull = useGameFull(), pregame = usePregame(), anthems = useAnthems(), captions = useCaptionPref(), voice = useVoicePref(), theme = useTheme();
  return (
    <div className="stack">
      <PageHead title="Settings" sub="How much of the front office you run yourself, how hard the job is, and your save." />
      <section className="sheet sheet-pad">
        <h3 style={{ marginBottom: 4 }}>Appearance</h3>
        <p className="small muted" style={{ margin: "0 0 var(--sp-3)" }}>Light paper or dark, for every page. Games are always played on the dark screen.</p>
        <Seg label="Appearance" value={theme.theme} onChange={(v) => theme.set(v)} options={[{ v: "light", label: "Light" }, { v: "dark", label: "Dark" }, { v: "auto", label: "Match this device" }]} />
      </section>

      <section className="sheet sheet-pad">
        <h3 style={{ marginBottom: 4 }}>Scouting</h3>
        <p className="small muted" style={{ margin: "0 0 var(--sp-3)" }}>Your scouts go out to a region for a week at a time and report back. You can send them yourself, or let your scouting director keep them busy where there’s the most to learn (your scouting list first).</p>
        <Seg label="Scouting" value={auto ? "auto" : "manual"} onChange={(v) => setAutoScouting(v === "auto")}
          options={[{ v: "manual", label: "I’ll send my scouts" }, { v: "auto", label: "My scouting director runs it" }]} />
        <p className="small" style={{ marginTop: "var(--sp-3)" }}><button className="btn btn-sm btn-quiet" onClick={() => go("scouting")}>Go to scouting</button></p>
      </section>

      <section className="sheet">
        <div className="sheet-head"><h2>Difficulty</h2><span className="note">change any of these whenever you like; they take effect at once</span></div>
        <table className="tbl difficulty">
          <tbody>
            {(Object.keys(DIFFICULTY_TEXT) as (keyof Difficulty)[]).map((k) => {
              const t = DIFFICULTY_TEXT[k];
              return (
                <tr key={k}>
                  <td className="l wrap" style={{ width: "34%" }}><strong>{t.title}</strong><div className="small muted">{t.about}</div></td>
                  <td className="l"><Seg label={t.title} value={difficulty[k]} onChange={(v) => setDifficulty({ [k]: v })} options={LEVELS.map((l) => ({ v: l, label: t.levels[l].label }))} /></td>
                  <td className="l wrap small muted">{t.levels[difficulty[k]].note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="sheet sheet-pad">
        <h3 style={{ marginBottom: 4 }}>Games</h3>
        <p className="small muted" style={{ margin: "0 0 var(--sp-3)" }}>A game you start, and any you watch, opens in the arena with the menus out of the way. It can take the whole screen, or fill this window. Escape gives the screen back without leaving the game.</p>
        <Seg label="Start games in full screen" value={gameFull.on ? "full" : "window"} onChange={(v) => gameFull.set(v === "full")} options={[{ v: "full", label: "Full screen" }, { v: "window", label: "Fill the window" }]} />
        <h4 style={{ margin: "var(--sp-4) 0 4px" }}>Pre-game show</h4>
        <p className="small muted" style={{ margin: "0 0 var(--sp-3)" }}>The lights go down and the starting lineups are introduced before the opening faceoff. It takes about a minute, and you can skip it. Big games are the playoffs, and any played outdoors or abroad.</p>
        <Seg label="Pre-game show" value={pregame.when} onChange={pregame.set} options={[{ v: "every", label: "Every game" }, { v: "big", label: "Big games" }, { v: "off", label: "Never" }]} />
        <h4 style={{ margin: "var(--sp-4) 0 4px" }}>Anthem</h4>
        <p className="small muted" style={{ margin: "0 0 var(--sp-3)" }}>The home club’s national anthem, on the arena organ, once the lineups have been introduced. The last lines take about twenty seconds and the whole of it just over a minute. With the game’s sound off, it’s left out.</p>
        <Seg label="Anthem" value={anthems.how} onChange={anthems.set} options={[{ v: "short", label: "The last lines" }, { v: "full", label: "In full" }, { v: "off", label: "None" }]} />
        <h4 style={{ margin: "var(--sp-4) 0 4px" }}>Commentary</h4>
        <p className="small muted" style={{ margin: "0 0 var(--sp-3)" }}>Captions call the goals, big saves and penalties under the 2D rink, and an analyst adds a few thoughts. The CC button at a game does the same.</p>
        <Seg label="Commentary captions" value={captions.on ? "on" : "off"} onChange={(v) => captions.set(v === "on")} options={[{ v: "on", label: "Show them" }, { v: "off", label: "Hide them" }]} />
        <p className="small muted" style={{ margin: "var(--sp-4) 0 var(--sp-3)" }}>In 3D the commentary is spoken. It says less the faster you watch, and it has its own volume, apart from the sound of the building.</p>
        <div className="row" style={{ gap: "var(--sp-4)", flexWrap: "wrap" }}>
          <Seg label="Commentary voice" value={voice.on ? "on" : "off"} onChange={(v) => voice.set(v === "on")} options={[{ v: "on", label: "Voice on" }, { v: "off", label: "Voice off" }]} />
          <label className="small row" style={{ gap: "var(--sp-2)" }}>Volume <VoiceVolume /></label>
        </div>
      </section>

      <SoundSettings />

      <section className="sheet sheet-pad">
        <h3 style={{ marginBottom: 4 }}>Ticker</h3>
        <p className="small muted" style={{ margin: "0 0 var(--sp-3)" }}>Scores, leaders, news and more, running along the bottom of every page. Point at it to hold it still, and click anything on it to go there.</p>
        <Seg label="Ticker" value={ticker.on ? "on" : "off"} onChange={(v) => ticker.set(v === "on")} options={[{ v: "on", label: "Show it" }, { v: "off", label: "Hide it" }]} />
      </section>

      <CareersPanel />
      <BackupPanel />
      <InstallPanel />

      <section className="sheet sheet-pad">
        <h3 style={{ marginBottom: 4 }}>Credits: commentary voice by elevenlabs.io</h3>
        <p className="small muted" style={{ margin: 0 }}>The spoken commentary in the 3D view was generated with <a className="link" href="https://elevenlabs.io" target="_blank" rel="noreferrer">ElevenLabs</a>. It isn’t the voice of any real broadcaster.</p>
      </section>
    </div>
  );
}
