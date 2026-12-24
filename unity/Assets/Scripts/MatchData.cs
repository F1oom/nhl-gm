// What the app sends: the match setup (arena, clubs, who's who) and chunks of the
// position timeline (src/engine/choreo/choreo.ts). Field names match the JSON.
using System;

namespace Nhl3D
{
    [Serializable]
    public class ArenaData
    {
        public string name = "Arena";
        public string city = "";
        public int capacity = 18000;
        public string[] tiers = { "lower", "club", "upper" };
        public int suiteRings = 1;
        public string scoreboard = "center";
        public string scoreboardSize = "large";
        public string roof = "flat";
        public string press = "press-level";
        public float camHeight = 48;
        public float camBack = 88;
        public float intimacy = 0.6f;
        public StadiumData stadium = new StadiumData(); // an outdoor game's (kind "": an ordinary night indoors)
        public BannerData[] banners = new BannerData[0]; // the home club's banners in the rafters
        public BoardData board = new BoardData();
        public string steel = "across"; // how the roof's trusses run: across, along or grid
        public int lowerRows; // rows in the lowest tier (0: worked out from the building's intimacy)
        public string[] extras = new string[0]; // the building's own features (Landmarks.cs)
    }

    /// The stadium an outdoor game is in, and the day's weather (src/engine/stadiums.ts).
    [Serializable]
    public class StadiumData
    {
        public string kind = ""; // football or baseball
        public string name = "", city = "", title = "", year = ""; public int capacity;
        public bool cfl, wrap; // a Canadian field; the upper decks go round the corners
        public string[] sides = new string[0]; // football: far, near, left, right, each a letter a level from the field up (Stadium.cs)
        public string main = ""; public float[] upper = { 0, 3 }, outfield = new float[0]; public float fence = 8; // baseball
        public int rows = 30, upperRows = 20;
        public string roof = "open", seat = "", wall = "", steel = "";
        public string[] back = new string[0], extras = new string[0];
        public string sky = "clear"; public bool day; // clear, overcast, snow, rain, wind, sun
        public float temp = -2, cold, snow; // how cold the crowd is (0 to 1), and how much snow is lying about
        public bool Is => !string.IsNullOrEmpty(kind);
        public bool roofed => roof != "open";
    }

    /// The scoreboard: its shape seen from above and its size in feet, how many rings of lamps go round it, and whether it has screens underneath.
    [Serializable]
    public class BoardData
    {
        public string shape = "box"; // box, round, stack (two rows of screens) or wedge
        public float w = 32, d = 26, h = 18, ringWide = 1f;
        public int rings = 1;
        public bool under;
    }

    [Serializable]
    public class BannerData
    {
        public string kind = "cup"; // cup (a championship) or number (a retired number)
        public string top = "";
        public string big = "";
    }

    [Serializable]
    public class ClubData
    {
        public string tri = "";
        public string name = "";
        public string shortName = "";
        public string primary = "#333333";
        public string secondary = "#cccccc";
        public string logo = ""; // URL of the club's logo PNG
        public KitData kit = new KitData(); // what it's wearing tonight
    }

    /// A club's uniform, drawn by the app (src/ui/kits.ts, kitArt.ts): the cloth as a picture (Kit.shader says how it's laid out), the
    /// crest as another, and the colours of the rest. Lengths in metres.
    [Serializable]
    public class KitData
    {
        public string sheet = "", crest = ""; // URLs
        public float crestX, crestY = 0.44f, crestW = 0.27f, crestH = 0.27f; // its middle (from the middle of the chest, above the hem) and its size
        public string crestEdge = ""; // the thin edge it's sewn on with ("": none)
        public string body = "", sleeve = "", sock = "", pants = "", helmet = "", gloves = "", trim = "", collar = "", collarTrim = ""; // (body "": not sent)
        public string number = "", outline = "", name = "", plate = "", armNumber = "", armOutline = ""; // (plate: the strip his name is sewn on, "": none)
        public float armDrop; // how much lower than usual the number on the sleeve is
        public float yoke; // where the yoke's lowest line is, above the hem (0: none): over it the sleeves carry on the shoulders' cloth
        public string fans = "", fans2 = ""; // the sweaters its fans wear
    }

    /// The jerseys the fans wear (src/ui/kitArt.ts, wearJson): the home club's, then the visitors', in the order they're in the picture that
    /// comes after (Bridge.Stands), which each club has on tonight, and each one's colour, its figures' and their outline's.
    [Serializable]
    public class WearData
    {
        public int home, away, homeNow, awayNow;
        public string[] body = new string[0], ink = new string[0], edge = new string[0];
    }

    [Serializable]
    public class KitPair { public KitData home = new KitData(); public KitData away = new KitData(); }

    [Serializable]
    public class RoleData
    {
        public int id;
        public string team = "home"; // home, away or ref
        public string kind = "F"; // F, D, G, ref, lines
        public int number = -1;
        public string name = "";
        public int skin = -1; // his skin tone, 0 (fair) to 4; -1 leaves it to the body his id draws (src/engine/choreo/skin.ts)
        public string body = ""; // the skater model he must have (a to h), or none
    }

    [Serializable]
    public class MatchSetup
    {
        public ArenaData arena = new ArenaData();
        public ClubData home = new ClubData();
        public ClubData away = new ClubData();
        public WearData wear = new WearData();
        public RoleData[] roles = new RoleData[0];
    }

    [Serializable]
    public class FrameData
    {
        public float t;
        public float[] puck = new float[3];
        public float[] p = new float[0]; // [role, x, y, heading, act] for each entity on the ice
        public bool cut;
        public bool n; // the puck's in the net for a goal
        public int c = -1; // the role carrying the puck, -1 when nobody has it
        public int k; // the Stanley Cup (StanleyCup.cs): 0 not here, 1 on the ice, 2 on its table, or the role who has it + 3
        public int[] b = new int[0], g = new int[0]; // the roles sat in a penalty box, and the ones thrown out of the game
    }

    /// A replay: frames from the timeline around a moment, played in slow motion while the show's clock is
    /// between `from` and `to`, from two or three cameras (Director.Replay). The play went at the
    /// end of the ice `side` (+1 or -1) points to.
    [Serializable]
    public class ReplayClip
    {
        public float from, to, at, side = 1; // `at`: the moment itself (the shot), on the timeline
        public string cam = "goal"; // goal, or a period's highlights: reel and reel2 by turns
        public string team = "home"; // whose colours the wipe is in
        public FrameData[] frames = new FrameData[0];
    }

    /// A stoppage: when it starts and when the puck is dropped, on the show's clock; why, whose moment it is and who it's about
    /// (player ids); and when the replays in it start and end (0: none).
    [Serializable]
    public class StopData { public float from, to, replay, replayEnd; public string cause = "", team = ""; public int[] who = new int[0]; }

    [Serializable]
    public class StopSet { public StopData[] stops = new StopData[0]; }

    [Serializable]
    public class ReplaySet { public ReplayClip[] clips = new ReplayClip[0]; }

    [Serializable]
    public class FrameChunk
    {
        public FrameData[] frames = new FrameData[0];
        public RoleData[] roles = new RoleData[0]; // roles added since the setup (new players dressing)
    }

    public static class Act
    {
        public const int Glide = 0, Skate = 1, Shoot = 2, Pass = 3, Check = 4, Save = 5, Faceoff = 6, Bench = 7, Celebrate = 8, Box = 9, Fight = 10, Down = 11, Slap = 12, Tip = 13, Poke = 14, Lineup = 15, Hit = 16, Beaten = 17,
            SigGoal = 18, SigArm = 19, SigIcing = 20, SigOffside = 21, SigWashout = 22, SigTrip = 23, SigHook = 24, SigSlash = 25, SigHigh = 26, SigHold = 27, SigInterfere = 28, SigRough = 29, SigCross = 30, SigBoard = 31, SigElbow = 32, SigBox = 33, Backhand = 34, Deke = 35, DekeR = 36, Scrum = 37, Shove = 38, Part = 39,
            // the Stanley Cup's been won (src/engine/choreo/cup.ts): celebrating, shaking hands, holding it up, beaten, and for the picture, stood or down on a knee
            Party = 40, Shake = 41, Lift = 42, Slump = 43, Pose = 44, Kneel = 45; // (the officials' signals)
    }
}
