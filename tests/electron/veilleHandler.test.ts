import { describe, expect, test } from "vitest";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { MARQUE_DU_PILOTE } from "../../src/veille.ts";
import { creeLaVeille, type Lanceur } from "../../src/electron/veilleHandler.ts";
import type { EtatDeVeille, PartieDuPilote } from "../../src/veille.ts";

/** Un faux processus : on ecrit sa sortie et on decide de sa fin. */
class FauxProcessus extends EventEmitter {
  stdout = new PassThrough();
  stderr = new PassThrough();
  ecris(texte: string) {
    this.stdout.write(texte);
  }
  finit(code: number | null) {
    this.stdout.end();
    this.stderr.end();
    // `close` arrive apres la fin des flux, comme pour un vrai processus.
    setImmediate(() => this.emit("close", code));
  }
}

/**
 * Le lanceur garde chaque processus cree ; l'arret rend `codeDArret` aussitot,
 * la lecture d'une capture rend `capture` (rien : la lecture echoue).
 */
function fauxLanceur(
  codeDArret: number | null = 0,
  capture?: string,
  codeDeVerification: number | null = 0,
  codeDeLiberation: number | null = 0,
) {
  const lances: { fichier: string; args: string[]; processus: FauxProcessus }[] = [];
  const lance: Lanceur = (fichier, args) => {
    const processus = new FauxProcessus();
    lances.push({ fichier, args, processus });
    if (args.at(-1)?.includes("kill -INT")) setImmediate(() => processus.emit("close", codeDArret));
    if (args.at(-1)?.includes("pkill -USR1")) setImmediate(() => processus.emit("close", codeDeVerification));
    if (args.at(-1)?.includes("fuser")) setImmediate(() => processus.emit("close", codeDeLiberation));
    if (args.at(-1)?.startsWith("base64")) {
      setImmediate(() => {
        if (capture !== undefined) processus.ecris(capture);
        processus.finit(capture === undefined ? 1 : 0);
      });
    }
    return processus;
  };
  return { lance, lances };
}

const attends = () => new Promise((resolve) => setImmediate(resolve));
const reglage = { commande: "s3s-sync -r -M 60", distribution: "" };

function veilleDeTest(
  codeDArret: number | null = 0,
  plateforme: NodeJS.Platform = "linux",
  capture?: string,
  codeDeVerification: number | null = 0,
  codeDeLiberation: number | null = 0,
) {
  const { lance, lances } = fauxLanceur(codeDArret, capture, codeDeVerification, codeDeLiberation);
  const etats: EtatDeVeille[] = [];
  const parties: PartieDuPilote[] = [];
  const veille = creeLaVeille({
    lance,
    plateforme,
    reglage,
    onChange: (etat) => etats.push(etat),
    onPartie: (partie) => parties.push(partie),
  });
  return { veille, lances, etats, parties };
}

describe("creeLaVeille", () => {
  test("lance la commande des reglages, et suit sa sortie", async () => {
    const { veille, lances, parties } = veilleDeTest();
    expect(veille.demarre()).toMatchObject({ statut: "en-cours", phase: "demarrage" });
    expect(lances).toHaveLength(1);
    expect(lances[0]?.fichier).toBe("bash");
    expect(lances[0]?.args.at(-1)).toContain("s3s-sync -r -M 60");

    // Comme le pilote l'ecrit : son evenement coupe le decompte de s3s, laisse
    // sans fin de ligne, et peut arriver en deux morceaux.
    const match = { type: "partie", nature: "battle", id: "u-1", stage: "11", resultat: "win" };
    lances[0]!.processus.ecris("Waiting for new battles... (checking every 1 minute)\nPress Ctrl+C to exit. 4");
    lances[0]!.processus.ecris(`2 \n${MARQUE_DU_PILOTE} {"type":"decompte",`);
    lances[0]!.processus.ecris(`"secondes":42}\n\r\n${MARQUE_DU_PILOTE} ${JSON.stringify({ ...match, statut: "envoi" })}\n`);
    lances[0]!.processus.ecris(`\n${MARQUE_DU_PILOTE} ${JSON.stringify({ ...match, statut: "envoyee" })}\n`);
    await attends();

    expect(veille.etat().parties).toMatchObject([{ stage: "Galeries Guppy", statut: "envoyee" }]);
    expect(veille.etat().journal).not.toContain("Press Ctrl+C to exit. 42");
    // L'historique recoit chaque evenement brut, l'annonce comme l'issue.
    expect(parties).toEqual([
      { nature: "battle", id: "u-1", stage: "11", resultat: "win", statut: "envoi" },
      { nature: "battle", id: "u-1", stage: "11", resultat: "win", statut: "envoyee" },
    ]);
  });

  test("ne lance pas une seconde veille par-dessus la premiere", () => {
    const { veille, lances } = veilleDeTest();
    veille.demarre();
    veille.demarre();
    expect(lances).toHaveLength(1);
  });

  test("l'arret envoie Ctrl+C, puis attend la fin reelle de la veille", async () => {
    const { veille, lances } = veilleDeTest();
    veille.demarre();
    const etat = await veille.arrete();

    expect(lances[1]?.args.at(-1)).toContain("kill -INT");
    // La verification finale tourne encore : la veille n'est pas finie.
    expect(etat.statut).toBe("arret-demande");

    lances[0]!.processus.ecris("Fin propre.\n");
    lances[0]!.processus.finit(0);
    await attends();
    await attends();
    expect(veille.etat()).toMatchObject({ statut: "arretee", codeDeSortie: 0 });
    expect(veille.etat().phase).toBeUndefined();
    expect(veille.etat().journal.at(-1)).toBe("Fin propre.");
  });

  test("« Vérifier maintenant » signale s3s pendant l'attente, et seulement alors", async () => {
    const { veille, lances } = veilleDeTest();
    veille.demarre();
    await veille.verifieMaintenant();
    expect(lances).toHaveLength(1);

    lances[0]!.processus.ecris(`\n${MARQUE_DU_PILOTE} {"type":"decompte","secondes":42}\n`);
    await attends();
    expect(await veille.verifieMaintenant()).toMatchObject({ verificationDemandee: true });
    expect(lances[1]?.args.at(-1)).toContain("pkill -USR1");
    // Une seconde demande avant la verification ne signale pas une seconde fois.
    await veille.verifieMaintenant();
    expect(lances).toHaveLength(2);

    lances[0]!.processus.ecris(`\n${MARQUE_DU_PILOTE} {"type":"verification","finale":false}\n`);
    await attends();
    expect(veille.etat().verificationDemandee).toBeUndefined();
  });

  test("sans pilote pour recevoir le signal, la demande retombe et le dit", async () => {
    const { veille, lances } = veilleDeTest(0, "linux", undefined, 1);
    veille.demarre();
    lances[0]!.processus.ecris(`\n${MARQUE_DU_PILOTE} {"type":"decompte","secondes":42}\n`);
    await attends();
    const etat = await veille.verifieMaintenant();
    expect(etat.verificationDemandee).toBeUndefined();
    expect(etat.erreur).toContain("pilote");
  });

  test("« Forcer et relancer » libere le verrou, puis lance la veille", async () => {
    const { veille, lances, etats } = veilleDeTest();
    const etat = await veille.forceEtRelance();
    expect(lances[0]?.args.at(-1)).toContain("fuser");
    expect(etats.some((e) => e.liberation === true)).toBe(true);
    expect(etat).toMatchObject({ statut: "en-cours", phase: "demarrage" });
    expect(etat.liberation).toBeUndefined();
    expect(lances[1]?.args.at(-1)).toContain("s3s-sync -r -M 60");
  });

  test("si l'autre synchro ne s'arrete pas, ne lance rien et le dit", async () => {
    const { veille, lances } = veilleDeTest(0, "linux", undefined, 0, 1);
    const etat = await veille.forceEtRelance();
    expect(etat.statut).toBe("arretee");
    expect(etat.liberation).toBeUndefined();
    expect(etat.erreur).toContain("ne s'est pas arrêtée");
    expect(lances).toHaveLength(1);
  });

  test("sans effet pendant qu'une veille de l'application tourne", async () => {
    const { veille, lances } = veilleDeTest();
    veille.demarre();
    await veille.forceEtRelance();
    expect(lances).toHaveLength(1);
  });

  test("attendsLaFin se resout a la fin de la veille, ou au bout du delai", async () => {
    const { veille, lances } = veilleDeTest();
    expect(await veille.attendsLaFin(10)).toBe(true);

    veille.demarre();
    expect(await veille.attendsLaFin(10)).toBe(false);

    const fin = veille.attendsLaFin(5000);
    lances[0]!.processus.finit(0);
    expect(await fin).toBe(true);
  });

  test("un arret qui n'aboutit pas laisse la veille en cours, et le dit", async () => {
    const { veille } = veilleDeTest(1);
    veille.demarre();
    expect(await veille.arrete()).toMatchObject({
      statut: "en-cours",
      erreur: "L'arrêt n'a pas pu être transmis à la veille.",
    });
  });

  test("une veille relancee repart d'une liste vide", async () => {
    const { veille, lances } = veilleDeTest();
    veille.demarre();
    lances[0]!.processus.ecris(
      `\n${MARQUE_DU_PILOTE} {"type":"partie","nature":"battle","statut":"envoyee","url":"https://stat.ink/@Gloup/spl3/a"}\n`,
    );
    lances[0]!.processus.finit(0);
    await attends();
    await attends();
    expect(veille.etat().parties).toHaveLength(1);

    expect(veille.demarre().parties).toEqual([]);
  });

  test("un lancement impossible est rapporte, sans rester « en cours »", async () => {
    const { veille, lances } = veilleDeTest();
    veille.demarre();
    lances[0]!.processus.emit("error", new Error("spawn wsl.exe ENOENT"));
    expect(veille.etat()).toMatchObject({ statut: "arretee", erreur: "Lancement impossible : spawn wsl.exe ENOENT" });
  });

  test("sous Windows, passe par wsl.exe", () => {
    const { veille, lances } = veilleDeTest(0, "win32");
    veille.demarre();
    expect(lances[0]?.fichier).toBe("wsl.exe");
  });

  test("ailleurs, se dit indisponible et ne lance rien", () => {
    const { veille, lances } = veilleDeTest(0, "darwin");
    expect(veille.etat().indisponible).toBe(true);
    veille.demarre();
    expect(lances).toHaveLength(0);
  });

  test("lit la capture de l'emulateur en image affichable", async () => {
    const { veille, lances } = veilleDeTest(0, "linux", "iVBORw0K\n");
    expect(await veille.capture("/stu/a.png")).toBe("data:image/png;base64,iVBORw0K");
    expect(lances[0]?.args.at(-1)).toBe("base64 -w0 -- '/stu/a.png'");
  });

  test("une capture illisible, ou qui n'en est pas une, ne rend rien", async () => {
    const { veille, lances } = veilleDeTest();
    expect(await veille.capture("/stu/a.png")).toBeUndefined();
    expect(await veille.capture("/etc/passwd")).toBeUndefined();
    expect(lances).toHaveLength(1);
  });
});
