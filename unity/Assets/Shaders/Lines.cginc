// Painted lines and woven mesh worked out in the shader, so they stay crisp close up and turn into an even tone far away
// instead of stair-steps and shimmer. Every distance is in feet.
#ifndef NHL_LINES_INCLUDED
#define NHL_LINES_INCLUDED

/// How far x changes from this pixel to the next.
float Step1(float x) { return max(length(float2(ddx(x), ddy(x))), 1e-5); }

/// A line `hw` either side of d = 0: how much of the pixel it covers.
half Cover(float d, float hw)
{
    float f = Step1(d), h = max(hw, f * 0.5);
    return saturate((h - abs(d)) / f + 0.5) * saturate(hw / h);
}

/// The inside of a shape (sd below 0).
half Fill(float sd) { return saturate(0.5 - sd / Step1(sd)); }

/// Threads every 1 unit of x, each `duty` wide: the share of the pixel they cover (exact, however small they get).
half Threads(float x, float duty)
{
    float f = Step1(x), a = x - f * 0.5, b = x + f * 0.5;
    float ia = floor(a) * duty + min(frac(a), duty), ib = floor(b) * duty + min(frac(b), duty);
    return saturate((ib - ia) / f);
}

float Seg(float2 p, float2 a, float2 b) { float2 q = p - a, d = b - a; return length(q - d * saturate(dot(q, d) / dot(d, d))); }
#endif
