import type { CampaignIndex } from "./siteArchive.js";
import { LocateFixed } from "lucide-react";

const date = (value: string) => value.replace("T"," ").replace("Z","");
const kind = { adcp:"ADCP", houle:"Houle", niveau:"Niveau" };
const coverage = { complete:"complète", partielle:"partielle", absente:"absente" };
const metres = (v: number) => v.toLocaleString("fr-FR",{ maximumFractionDigits:3 });

type Location = { selected?: string; select: (id?: string) => void };

function Station({ station: s, selected, select }: Location & { station: CampaignIndex["stations"][number] }) {
  const profile = s.premier_profil;
  return (
    <details className="site-check">
      <summary>
        <strong>{kind[s.type]} · {s.id}</strong>
        <div className={!s.dans_emprise || s.couverture !== "complete" ? "campaign-gap" : "atlas-note"}>
          {s.dans_emprise ? "Dans l’emprise" : "Hors emprise"} · période {coverage[s.couverture]}
        </div>
      </summary>
      <div>{s.source} · {s.horloge} · {s.repere}</div>
      <div className="atlas-row">X {metres(s.local[0])} · Z {metres(s.local[1])} m
        {s.dans_emprise && <button aria-label={"Localiser " + s.id} title="Localiser sur le fond"
          aria-pressed={selected === s.id} onClick={() => select(selected === s.id ? undefined : s.id)}>
          <LocateFixed />
        </button>}
      </div>
      <div>{date(s.debut_utc)} au {date(s.fin_utc)} UTC</div>
      <div>{s.dans_fenetre} / {s.mesures} instants dans la fenêtre · pas {s.pas_s} s</div>
      {!!s.manquants && <div className="campaign-gap">
        Série : {s.manquants} instant(s) manquant(s)
        <div className="site-check-scroll">
          {s.lacunes.slice(0,100).map(g => <div key={g.avant}>{date(g.avant)} à {date(g.apres)} · {g.manquants}</div>)}
          {s.lacunes.length > 100 && <div>100 premières lacunes sur {s.lacunes.length}</div>}
        </div>
      </div>}
      {profile && <>
        <div>Premier profil · {date(profile.utc)} UTC</div>
        <div className="site-check-scroll">
          <table aria-label="Profil ADCP">
            <thead><tr><th>Prof. (m)</th><th>Est (m/s)</th><th>Nord (m/s)</th></tr></thead>
            <tbody>{profile.cellules.map(c => <tr key={c.profondeur_m}>
              <th>{metres(c.profondeur_m)}</th><td>{metres(c.est_m_s)}</td><td>{metres(c.nord_m_s)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </details>
  );
}

export function SiteCampaigns({ inventory, selected, select }: Location & { inventory: CampaignIndex }) {
  return (
    <div className="site-campaigns">
      <div className="atlas-note">Fenêtre UTC · {date(inventory.debut_utc)} au {date(inventory.fin_utc)}</div>
      {inventory.stations.map(s => <Station station={s} key={s.id} selected={selected} select={select} />)}
      <div className="atlas-note">Inventaire uniquement · aucun forçage affecté</div>
    </div>
  );
}
