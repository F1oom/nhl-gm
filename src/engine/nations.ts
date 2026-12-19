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

const NORTH_AMERICAN_FIRST = ["Liam","Noah","Ethan","Lucas","Mason","Owen","Nathan","Carter","Jack","Cole","Ryan","Dylan","Tyler","Brady","Hunter","Connor","Logan","Nolan","Easton","Aiden","Beckett","Zachary","Gabriel","Samuel","Caleb","Wyatt","Landon","Brayden","Jaxon","Cooper","Austin","Blake","Chase","Colby","Dawson","Drew","Evan","Finn","Gavin","Grady","Hayden","Isaac","Jake","Jordan","Kaden","Kyle","Luke","Matthew","Max","Mitchell","Parker","Reid","Riley","Sawyer","Seth","Shane","Spencer","Trent","Tristan","Wade","Will"];
const POOLS: Record<string, { first: string[]; last: string[] }> = {
  CAN: { first: [...NORTH_AMERICAN_FIRST, ...["Mathis","Xavier","Olivier","Felix","Antoine","Thomas","Alexis","Maxime","Raphael","Zachary","Emile","Justin"]], last: ["Boucher","Tremblay","Gauthier","Paquette","Beaulieu","MacGregor","Gallagher","Walsh","Ingram","Lavoie","Fortier","McKinnon","Sinclair","Delorme","Rourke","Harlow","Thibault","MacAulay","Kerrigan","Mercier","Caldwell","Arsenault","Belanger","Bouchard","Cormier","Dagenais","Desrosiers","Doucet","Gagnon","Leblanc","Lemieux-Roy","Ouellet","Poirier","Richard-Cote","Vachon","Archibald","Beaton","Cameron","Chisholm","Dunphy","Fraser","Gillis","MacDougall","MacIsaac","MacNeil","McCrimmon","McGillivray","McLeod","Munro","Murchison","Rankin","Sutherland","Abbott","Bannister","Bexley","Carmody","Corrigan","Dempster","Ellery","Fenwick","Garland","Gorman","Hawley","Hollis","Kearney","Langdon","Larkin","Mahon","Moffat","Nesbitt","Pendleton","Prentice","Redmond","Ruddock","Shields","Stanton","Thorburn","Varley","Whitlock","Yardley","Brisebois","Charbonneau","Desjardins","Gendron","Lachance","Marchessault-Pare","Pomerleau","Sauve","Turcotte"] },
  USA: { first: NORTH_AMERICAN_FIRST, last: ["Anderson","Quinn","Callahan","Brennan","Whitaker","Sullivan","Hendricks","Moreland","Prescott","Keating","Dorsey","Fitzgerald","Halvorsen","Lowry","Kowalski","Okafor","Ricci","Barlow","Mahoney","Reyes","Garrity","Sheehan","Bauman","Ashford","Benning","Brandt","Bristow","Carney","Coughlin","Crowell","Delaney","Donnelly","Easterly","Finnegan","Gaffney","Gilmore","Granger","Hadley","Halloran","Hammond","Hartwell","Hennessey","Holloway","Kendrick","Kinsella","Lacroix","Lindahl","Lockhart","McAllister","McCaffrey","McGovern","Merriman","Novotny","Pruitt","Radford","Ralston","Rafferty","Sandoval","Schaefer","Slattery","Stroud","Talbot","Tennant","Thorpe","Underwood","Vandermeer","Wakefield","Waverly","Westbrook","Winslow","Yost","Zielinski","Ostrowski","Brzezinski","Nadeau","Pruett","Delgado","Moreno","Hanrahan","Gustafson","Lindgren-Shaw","Olander"] },
  SWE: { first: ["Elias","Oliver","Emil","Rasmus","Viktor","Albin","Hugo","Isak","Linus","Melvin","Axel","Filip","Ludvig","Noah","Theo","Anton","Arvid","Casper","Edvin","Gustav","Hampus","Jesper","Lukas","Malte","Nils","Oscar","Sixten","Vilgot","Wilmer","Alvin"], last: ["Eriksson","Larsson","Carlsson","Olofsson","Nystrom","Holm","Soderberg","Lindqvist","Bergstrand","Sjoberg","Wallin","Hedlund","Ekstrom","Stromberg","Nordin","Fagerlund","Abrahamsson","Akerlund","Bjorklund","Dahlgren","Engstrom","Forsberg-Lind","Granlund","Hallberg","Holmqvist","Isaksson","Jakobsson","Karlberg","Lundqvist-Ahl","Magnusson","Nordqvist","Ohman","Palmqvist","Rydberg","Sandberg","Sundstrom","Tornqvist","Westerlund","Wikstrom","Asplund"] },
  FIN: { first: ["Aleksi","Eetu","Joonas","Kasper","Leevi","Niko","Oskari","Rasmus","Topias","Veeti","Aatu","Onni","Eemil","Juho","Arttu","Elmeri","Iiro","Jere","Lauri","Miro","Otto","Roope","Santeri","Valtteri","Ville","Tuomas"], last: ["Virtanen","Jokinen","Kallio","Heikkinen","Lehtonen","Makinen","Nieminen","Salonen","Koskinen","Laaksonen","Hiltunen","Kivela","Saarinen","Turunen","Ahonen","Halonen","Hakala","Heinonen","Hyvonen","Jaaskelainen","Karjalainen","Keskinen","Kettunen","Kinnunen","Laitinen","Leppanen","Lindroos","Manninen","Miettinen","Nurmi","Oksanen","Peltonen","Pitkanen","Rautio","Riihimaki","Sirvio","Tuominen","Vainio","Valimaki"] },
  RUS: { first: ["Nikita","Pavel","Dmitri","Ivan","Artyom","Kirill","Maxim","Egor","Matvei","Danila","Ilya","Semyon","Timur","Yaroslav","Alexei","Andrei","Arseni","Bogdan","Denis","Fyodor","Gleb","Grigori","Lev","Mikhail","Roman","Stepan","Vadim","Zakhar"], last: ["Ivanov","Petrov","Yakovlev","Sokolov","Volkov","Morozov","Zaitsev","Orlov","Belyaev","Gromov","Lebedev","Antonov","Frolov","Abramov","Alekseev","Baranov","Bogdanov","Bystrov","Chernov","Davydov","Dorofeev","Egorov","Fomin","Gusev","Ignatyev","Kalinin","Karpov","Kiselyov","Komarov","Kudryavtsev","Lazarev","Medvedev","Nikitin","Novikov","Pavlov","Polyakov","Rodionov","Semyonov","Sorokin","Tarasov","Tikhonov","Vlasov","Yegorov","Zhukov"] },
  CZE: { first: ["Adam","Jakub","Matej","Ondrej","Tomas","Vojtech","David","Filip","Lukas","Stepan","Dominik","Marek","Daniel","Jan","Josef","Martin","Michal","Petr","Radek","Vit"], last: ["Novak","Dvorak","Zima","Horak","Kucera","Prochazka","Cerny","Benes","Fiala","Pokorny","Kral","Sedlacek","Vesely","Blazek","Cermak","Dolezal","Hajek","Holub","Jelinek","Kadlec","Kopecky","Kratochvil","Machala","Moravec","Musil","Nemec","Pospisil","Ruzicka","Simek","Soukup","Stastny-Hora","Urban","Vacek","Zeman"] },
  SVK: { first: ["Samuel","Adam","Martin","Simon","Tomas","Marek","Jakub","Dalibor","Matus","Filip","Juraj","Lukas","Patrik","Peter","Richard"], last: ["Hudacek","Kovac","Takac","Baranek","Lukac","Mraz","Polak","Sramek","Varga","Zelenak","Balaz","Bielik","Dzurilla","Gajdos","Hrivnak","Jurcik","Kollar","Mikulas","Nagy","Oravec","Rusnak","Sedlak","Tomek","Vrabel"] },
  SUI: { first: ["Luca","Nico","Janis","Gian","Noah","Lian","Timo","Joel","Fabio","Marco","Yannick","Dario","Levin","Sandro","Simon"], last: ["Meier","Brunner","Gerber","Suter","Baumann","Frei","Kunz","Zurbriggen","Ammann","Hollenstein","Bachmann","Furrer","Gisler","Hess","Keller","Lehmann-Rey","Moser","Reber","Schmid","Steiner","Wyss","Zbinden"] },
  GER: { first: ["Leon","Jonas","Lukas","Maximilian","Moritz","Tim","Finn","Paul","Niklas","Julian","Ben","Elias","Felix","Jannik","Luis","Tobias"], last: ["Schneider","Fischer","Weber","Becker","Hoffmann","Wagner","Krause","Lehmann","Zimmer","Hartmann","Bauer","Brandl","Ebner","Friedrich","Graf","Huber","Kaiser","Lang","Lorenz","Neumann","Pohl","Roth","Schulze","Vogel","Winkler"] },
  LAT: { first: ["Rudolfs","Kristers","Eduards","Martins","Roberts","Dans","Arturs","Gustavs","Janis","Oskars","Ralfs"], last: ["Ozols","Berzins","Kalnins","Liepins","Balodis","Zarins","Krumins","Abols","Dzerins","Freimanis","Jansons","Kalejs","Lacis","Rozitis","Vitols"] },
  DEN: { first: ["Mikkel","Frederik","Mathias","Oliver","Magnus","Emil","Jonas","Anders","Kasper","Rasmus","Villads"], last: ["Jensen","Nielsen","Hansen","Pedersen","Kristensen","Larsen","Mortensen","Andersen","Christiansen","Holm-Bech","Lauridsen","Madsen","Rasmussen","Thomsen","Vestergaard"] },
  NOR: { first: ["Sander","Mats","Tobias","Eirik","Henrik","Jonas","Kristian","Andreas","Even","Magnus","Sondre"], last: ["Johansen","Olsen","Haugen","Bakke","Solberg","Lunde","Dahl","Berg","Eide","Haugland","Moen","Nygaard","Rustad","Stromsnes","Vik"] },
};

/** A scout's or staffer's nation, from the region he covers. */
export function regionNation(region: string, pick: number): string {
  return region === "USA" ? "USA" : region === "SWE" || region === "FIN" || region === "RUS" ? region
    : region === "CZE" ? (pick % 3 === 0 ? "SVK" : "CZE") : region === "EUR" ? ["SUI", "GER", "LAT", "DEN"][pick % 4]
    : pick % 4 === 0 ? "USA" : "CAN";
}

/** A name that fits the nation, never one in `taken` (real players). Its own dice, from the id, so nothing else shifts. */
export function nameFor(id: number, nation: string, taken?: ReadonlySet<string>): string {
  const pool = POOLS[nation] ?? POOLS.CAN;
  const rng = new Rng((Math.imul(id, 2246822519) ^ 0x5bd1e995) >>> 0);
  for (let i = 0; i < 40; i++) {
    const name = `${pool.first[rng.int(0, pool.first.length - 1)]} ${pool.last[rng.int(0, pool.last.length - 1)]}`;
    if (!taken?.has(name)) return name;
  }
  return `${pool.first[0]} ${pool.last[0]}-${id % 97}`;
}
