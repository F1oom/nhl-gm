// The jerseys in the stands: every one the two clubs have is in one picture the app draws (src/ui/kitArt.ts, drawWorn), two across, and
// under them ten figures for the numbers on their backs (red, their outline green).
#ifndef NHL_WEAR_INCLUDED
#define NHL_WEAR_INCLUDED
sampler2D _Wear; float4 _WearCells; // how wide and how high a jersey is in it, how high the figures are, and whether it has come yet
float4 _WearInk[12], _WearEdge[12];
#define WEAR_ACROSS (1.33 / 0.84 * 0.4375) // (a fan's a little smaller than the jersey's drawn for)

/// A place on a jersey (its front, then a sleeve, then its back, 0 to 1 across them all): on the body x is metres to the right of its
/// middle as you look at it and v runs from the hem (0) to the collar (1.12); down a sleeve v runs from the shoulder to the cuff.
float2 WearAt(float part, float x, float back, float v)
{
    return part < 0.5 ? float2(clamp(x * WEAR_ACROSS, -0.21, 0.21) + 0.21875 + back * 0.5625, v / 1.12) : float2(0.5, 1 - v);
}
/// Where that is in the picture, on jersey `kit`. (Kept off the edges, where the next jersey's smaller copies run in.)
float2 WearUV(float2 q, float kit)
{
    float row = floor(kit * 0.5 + 0.01); return float2((kit - row * 2 + q.x) * _WearCells.x, 1 - (row + 1 - clamp(q.y, 0.02, 0.985)) * _WearCells.y);
}
#endif
