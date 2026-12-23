import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { creeLesAutomatismes, prochaineEcheance } from "../../src/electron/automatismes.ts";

describe("prochaineEcheance", () => {
  test("aujourd'hui si l'heure n'est pas passee, demain sinon", () => {
    const midi = new Date(2026, 10, 28, 12, 0).getTime();
    expect(prochaineEcheance("21:00", midi)).toBe(new Date(2026, 10, 28, 21, 0).getTime());
    expect(prochaineEcheance("08:30", midi)).toBe(new Date(2026, 10, 29, 8, 30).getTime());
    expect(prochaineEcheance("", midi)).toBeUndefined();
  });
});

describe("creeLesAutomatismes", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 10, 28, 12, 0) }));
  afterEach(() => vi.useRealTimers());

  function cree(options: { arretApresMs?: number; heureDeDemarrage?: string } = {}) {
    let enCours = false;
    const d = {
      finDeSerieMs: 30 * 60_000,
      arretApresMs: options.arretApresMs ?? 0,
      heureDeDemarrage: options.heureDeDemarrage ?? "",
      veilleEnCours: () => enCours,
      demarreLaVeille: vi.fn(() => {
        enCours = true;
      }),
      arreteLaVeille: vi.fn(() => {
        enCours = false;
      }),
      onFinDeSerie: vi.fn(),
      onArretAutomatique: vi.fn(),
    };
    return { a: creeLesAutomatismes(d), d, demarre: () => (enCours = true) };
  }

  test("la serie finit 30 min apres la derniere partie, chaque partie repoussant l'echeance", () => {
    const { a, d } = cree();
    a.surPartie("envoyee");
    vi.advanceTimersByTime(20 * 60_000);
    a.surPartie("envoyee");
    vi.advanceTimersByTime(20 * 60_000);
    expect(d.onFinDeSerie).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10 * 60_000);
    expect(d.onFinDeSerie).toHaveBeenCalledTimes(1);
  });

  test("la veille s'arrete seule apres l'inactivite reglee, pas avant", () => {
    const { a, d, demarre } = cree({ arretApresMs: 45 * 60_000 });
    demarre();
    a.surVeilleDemarree();
    vi.advanceTimersByTime(40 * 60_000);
    a.surPartie("envoyee");
    vi.advanceTimersByTime(40 * 60_000);
    expect(d.arreteLaVeille).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5 * 60_000);
    expect(d.arreteLaVeille).toHaveBeenCalledTimes(1);
    expect(d.onArretAutomatique).toHaveBeenCalledTimes(1);
  });

  test.each(["deja", "echec"] as const)("une partie « %s » prouve qu'on joue : l'arret est repousse", (statut) => {
    const { a, d, demarre } = cree({ arretApresMs: 30 * 60_000 });
    demarre();
    a.surVeilleDemarree();
    vi.advanceTimersByTime(25 * 60_000);
    a.surPartie(statut);
    vi.advanceTimersByTime(25 * 60_000);
    expect(d.arreteLaVeille).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5 * 60_000);
    expect(d.arreteLaVeille).toHaveBeenCalledTimes(1);
  });

  test("l'annonce d'un envoi ne compte pas : seule son issue repousse l'arret", () => {
    const { a, d, demarre } = cree({ arretApresMs: 30 * 60_000 });
    demarre();
    a.surVeilleDemarree();
    vi.advanceTimersByTime(25 * 60_000);
    a.surPartie("envoi");
    vi.advanceTimersByTime(5 * 60_000);
    expect(d.arreteLaVeille).toHaveBeenCalledTimes(1);
  });

  test("sans reglage, ou veille arretee a la main, rien ne s'arrete", () => {
    const { a, d, demarre } = cree({ arretApresMs: 10 * 60_000 });
    demarre();
    a.surVeilleDemarree();
    a.surVeilleArretee();
    vi.advanceTimersByTime(60 * 60_000);
    expect(d.arreteLaVeille).not.toHaveBeenCalled();
  });

  test("la veille part a l'heure dite, chaque jour", () => {
    const { a, d } = cree({ heureDeDemarrage: "21:00" });
    vi.advanceTimersByTime(9 * 60 * 60_000 - 1);
    expect(d.demarreLaVeille).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(d.demarreLaVeille).toHaveBeenCalledTimes(1);
    d.arreteLaVeille();
    vi.advanceTimersByTime(24 * 60 * 60_000);
    expect(d.demarreLaVeille).toHaveBeenCalledTimes(2);
    a.arrete();
    vi.advanceTimersByTime(48 * 60 * 60_000);
    expect(d.demarreLaVeille).toHaveBeenCalledTimes(2);
  });
});
