/**
 * Nations for invented players, and names that fit them. A generated player's
 * nation comes from his id (the league's mix: about 40% Canadian, a quarter
 * American, then the Swedes, Finns, Russians and the rest), and his name is
 * drawn from that nation's pools, so a Finn isn't called Pavel Johansson.
 */
import { Rng } from "./sim/rng.ts";

/** A player's nation by the league's mix, from his id (the same every time). */
export function hashNation(id: number): string {
  const r = ((Math.imul(id ^ 0x9e3779b9, 2654435761) >>> 0) % 1000) / 1000;
  const mix: [number, string][] = [[0.4, "CAN"], [0.66, "USA"], [0.76, "SWE"], [0.82, "FIN"], [0.88, "RUS"], [0.91, "CZE"], [0.93, "SUI"], [0.95, "SVK"], [0.97, "GER"], [0.98, "LAT"], [0.99, "DEN"], [1.01, "NOR"]];
  return mix.find(([p]) => r < p)![1];
}

const NORTH_AMERICAN_FIRST = ["Liam", "Noah", "Ethan", "Lucas", "Mason", "Owen", "Nathan", "Carter", "Jack", "Cole", "Ryan", "Dylan", "Tyler", "Brady", "Hunter", "Connor", "Logan", "Nolan", "Easton", "Aiden", "Beckett", "Zachary", "Gabriel", "Samuel", "Caleb", "Wyatt", "Landon", "Brayden", "Jaxon", "Cooper"];
const POOLS: Record<string, { first: string[]; last: string[] }> = {
  CAN: { first: [...NORTH_AMERICAN_FIRST, "Mathis", "Xavier", "Olivier", "Felix", "Antoine"], last: ["Boucher", "Tremblay", "Gauthier", "Paquette", "Beaulieu", "MacGregor", "Gallagher", "Walsh", "Ingram", "Dubois", "Lavoie", "Fortier", "McKinnon", "Sinclair", "Delorme", "Rourke", "Harlow", "Thibault", "MacAulay", "Pelletier", "Bergeron-Lacasse", "Kerrigan", "Strand", "Mercier", "Caldwell"] },
  USA: { first: NORTH_AMERICAN_FIRST, last: ["Anderson", "Quinn", "Walsh", "Callahan", "Brennan", "Whitaker", "Sullivan", "Hendricks", "Moreland", "Prescott", "Keating", "Dorsey", "Fitzgerald", "Halvorsen", "Lowry", "Kowalski", "Okafor", "Ricci", "Barlow", "Mahoney", "Thornton-Hale", "Reyes", "Garrity", "Sheehan", "Bauman"] },
  SWE: { first: ["Elias", "Oliver", "Emil", "Rasmus", "Viktor", "Albin", "Hugo", "Isak", "Linus", "Melvin", "Axel", "Filip", "Ludvig", "Noah", "Theo"], last: ["Eriksson", "Larsson", "Carlsson", "Olofsson", "Nystrom", "Holm", "Soderberg", "Lindqvist", "Bergstrand", "Sjoberg", "Wallin", "Hedlund", "Ekstrom", "Stromberg", "Nordin", "Fagerlund"] },
  FIN: { first: ["Aleksi", "Eetu", "Joonas", "Kasper", "Leevi", "Niko", "Oskari", "Rasmus", "Topias", "Veeti", "Aatu", "Onni", "Eemil", "Juho"], last: ["Virtanen", "Jokinen", "Kallio", "Heikkinen", "Lehtonen", "Makinen", "Nieminen", "Salonen", "Koskinen", "Laaksonen", "Rantanen-Hela", "Hiltunen", "Kivela", "Saarinen", "Turunen"] },
  RUS: { first: ["Nikita", "Pavel", "Dmitri", "Ivan", "Artyom", "Kirill", "Maxim", "Egor", "Matvei", "Danila", "Ilya", "Semyon", "Timur", "Yaroslav"], last: ["Ivanov", "Petrov", "Yakovlev", "Markov", "Sokolov", "Volkov", "Kuznetsov-Belov", "Morozov", "Zaitsev", "Orlov", "Belyaev", "Gromov", "Lebedev", "Antonov", "Frolov"] },
  CZE: { first: ["Adam", "Jakub", "Matej", "Ondrej", "Tomas", "Vojtech", "David", "Filip", "Lukas", "Stepan", "Dominik", "Marek"], last: ["Novak", "Dvorak", "Zima", "Horak", "Kucera", "Prochazka", "Cerny", "Benes", "Fiala", "Pokorny", "Kral", "Sedlacek", "Vesely"] },
  SVK: { first: ["Samuel", "Adam", "Martin", "Simon", "Tomas", "Marek", "Jakub", "Dalibor", "Matus", "Filip"], last: ["Hudacek", "Kovac", "Takac", "Baranek", "Lukac", "Mraz", "Polak", "Sramek", "Varga", "Zelenak"] },
  SUI: { first: ["Luca", "Nico", "Janis", "Gian", "Noah", "Lian", "Timo", "Joel", "Fabio", "Marco"], last: ["Meier", "Brunner", "Gerber", "Suter", "Baumann", "Frei", "Kunz", "Zurbriggen", "Ammann", "Hollenstein"] },
  GER: { first: ["Leon", "Jonas", "Lukas", "Maximilian", "Moritz", "Tim", "Finn", "Paul", "Niklas", "Julian"], last: ["Schneider", "Fischer", "Weber", "Becker", "Hoffmann", "Wagner", "Krause", "Lehmann", "Zimmer", "Hartmann"] },
  LAT: { first: ["Rudolfs", "Kristers", "Eduards", "Martins", "Roberts", "Dans", "Arturs"], last: ["Ozols", "Berzins", "Kalnins", "Liepins", "Balodis", "Zarins", "Krumins"] },
  DEN: { first: ["Mikkel", "Frederik", "Mathias", "Oliver", "Magnus", "Emil", "Jonas"], last: ["Jensen", "Nielsen", "Hansen", "Pedersen", "Kristensen", "Larsen", "Mortensen"] },
  NOR: { first: ["Sander", "Mats", "Tobias", "Eirik", "Henrik", "Jonas", "Kristian"], last: ["Johansen", "Olsen", "Haugen", "Bakke", "Solberg", "Lunde", "Dahl"] },
};

/** A name that fits the nation, never one in `taken` (real players). Its own dice, from the id, so nothing else shifts. */
export function nameFor(id: number, nation: string, taken?: ReadonlySet<string>): string {
  const pool = POOLS[nation] ?? POOLS.CAN;
  const rng = new Rng((Math.imul(id, 2246822519) ^ 0x5bd1e995) >>> 0);
  for (let i = 0; i < 20; i++) {
    const name = `${pool.first[rng.int(0, pool.first.length - 1)]} ${pool.last[rng.int(0, pool.last.length - 1)]}`;
    if (!taken?.has(name)) return name;
  }
  return `${pool.first[0]} ${pool.last[0]}-${id % 97}`;
}
