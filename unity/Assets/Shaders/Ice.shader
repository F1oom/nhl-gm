// The ice. Its markings are worked out here from the rule book's measurements (Lines.cginc), so they're sharp from any camera;
// over them, as on real ice, lie the skate scratches and the snow, which build up where the players skate (Scripts/IceWear.cs).
// It mirrors the men, the boards and the nets softly (Scripts/IceMirror.cs) and the rest of the building faintly.
Shader "NHL/Ice"
{
    Properties
    {
        _Logo ("Centre logo", 2D) = "black" {}
        _LogoSize ("Its width in feet (0: none)", Float) = 0
        _Marks ("Sponsors", 2D) = "black" {}
        _Pick ("Which four marks", Vector) = (0,1,2,3)
        _Scratch ("Scratches: slope, white, cloud", 2D) = "grey" {}
        _Wear ("Where it's been skated", 2D) = "black" {}
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        CGPROGRAM
        #pragma surface surf Ice noforwardadd noambient novertexlights nolightmap nodynlightmap nodirlightmap noshadowmask nometa exclude_path:deferred exclude_path:prepass
        #pragma target 3.0
        #include "Rig.cginc"
        #include "Lines.cginc"
        sampler2D _Logo, _Marks, _Scratch, _Wear, _MirrorTex;
        float _LogoSize; float4 _Pick; half _MirrorReady;
        struct Input { float3 worldPos; float4 screenPos; };
        struct IceOut { fixed3 Albedo; fixed3 Normal; half3 Emission; half Specular; fixed Alpha; half2 Slope; half Gloss; half Snow; half4 Mirror; float3 World; };

        half4 LightingIce(IceOut s, half3 v, half atten)
        {
            half3 n = normalize(half3(s.Slope.x, 1, s.Slope.y));
            half nv = saturate(v.y);
            half3 light = RigLight(s.World, half3(0, 1, 0), _WorldSpaceLightPos0.xyz, atten);
            half3 c = s.Albedo * light;
            // what stands on it, upside down: strong at a low angle, faint from high in the stands
            half low = pow(1 - nv, 3), f = (0.34 + 0.55 * low) * (1 - s.Snow * 0.6);
            c = c * (1 - s.Mirror.a * f) + s.Mirror.rgb * f;
            // the lamps' long soft glints, and the building
            half3 h = normalize(_WorldSpaceLightPos0.xyz + v);
            half pw = exp2(s.Gloss * 9 + 1);
            c += _RigKey.rgb * (0.02 * pow(saturate(dot(n, h)), pw) * (pw + 2) * 0.12 * atten);
            c += RigMirror(s.World, n, v, s.Gloss) * RigSheen(half3(0.03, 0.03, 0.03), s.Gloss, nv) * 1.5 * (1 - s.Mirror.a * f);
            return half4(c, 1);
        }

        /// One of the four sponsors' marks in the neutral zone (the picture's bottom third: eight of them, 512 x 256 each).
        half4 Mark(float2 p)
        {
            float2 c = float2(p.x < 0 ? -14.0 : 14.0, p.y < 0 ? -31.5 : 31.5), size = float2(17, 8.5), q = (p - c) / size;
            half k = p.x < 0 ? (p.y < 0 ? _Pick.x : _Pick.y) : (p.y < 0 ? _Pick.z : _Pick.w);
            float2 cell = float2(0.25, 1.0 / 6), at = (q + 0.5 + float2(fmod(k, 4), k < 3.5 ? 1.0 : 0.0)) * cell, g = cell / size;
            half4 m = tex2Dgrad(_Marks, at, ddx(p) * g, ddy(p) * g);
            return max(abs(q.x), abs(q.y)) < 0.495 ? m : half4(0, 0, 0, 0);
        }

        void surf (Input IN, inout IceOut o)
        {
            float2 p = IN.worldPos.xz, a = abs(p);
            half3 paint = half3(0.56, 0.615, 0.67);
            const half3 red = half3(0.57, 0.008, 0.022), blue = half3(0.004, 0.045, 0.36);

            // the crease: 8 ft wide and closed by a 6 ft arc
            float2 k = float2(89 - a.x, a.y);
            float crease = max(max(length(k) - 6, k.y - 4), -k.x);
            paint = lerp(paint, half3(0.16, 0.42, 0.72), Fill(crease) * 0.92);
            paint *= 1 - 0.45 * saturate(1.15 - length(float2((a.x - 90.4) / 2.4, a.y / 3.7))) * saturate((a.x - 88.8) * 2); // the shade inside the net
            half4 ad = Mark(p);
            paint = lerp(paint, ad.rgb, ad.a * 0.85);

            // the thin red lines (2 in), all by their middles
            float2 q = a - float2(a.x > 44.5 ? 69.0 : 20.0, 22.0), aq = abs(q); // the nearest faceoff spot
            float r = length(q), end = a.x > 44.5 ? 0.0 : 100.0; // (written as decimals: whole numbers come out of the WebGL compiler as nearly nothing)
            float d = abs(a.x - 89);
            d = min(d, Seg(a, float2(89, 11), float2(100, 14)));        // behind the net
            d = min(d, abs(r - 0.92));                                  // the spot's edge
            d = min(d, abs(r - 15) + end);
            d = min(d, Seg(aq, float2(2, 0.75), float2(6, 0.75)) + end); // the Ls beside it
            d = min(d, Seg(aq, float2(2, 0.75), float2(2, 3.75)) + end);
            d = min(d, Seg(aq, float2(2.9, 15), float2(2.9, 17)) + end); // the hash marks
            d = min(d, max(abs(crease), -k.x));
            d = min(d, p.y < 0 ? abs(length(p + float2(0, 42.5)) - 10) : 100.0); // the referee's crease
            half redOn = Cover(d, 1.0 / 12);
            // and the solid red: the centre line with its white blocks, the spots
            redOn = max(redOn, Fill(max(r - 0.92, aq.x - 0.62)));
            half middle = Fill(a.x - 0.5), block = Cover(a.x, 0.14) * Cover(frac(p.y / 1.6) * 1.6 - 0.8, 0.45);
            redOn = max(redOn, middle * (1 - block));
            paint = lerp(paint, red, redOn);
            paint = lerp(paint, blue, max(max(Fill(abs(a.x - 25) - 0.5), Fill(length(p) - 0.5)), Cover(length(p) - 15, 1.0 / 12)));

            // the club's logo covers the line and the spot under it
            if (_LogoSize > 0)
            {
                half4 l = tex2Dgrad(_Logo, p / _LogoSize + 0.5, ddx(p) / _LogoSize, ddy(p) / _LogoSize);
                l.a *= max(a.x, a.y) < _LogoSize * 0.498;
                paint = lerp(paint, l.rgb, l.a);
            }

            // on top: scratches (two sizes, turned, so they never repeat side by side) and snow
            half4 s1 = tex2D(_Scratch, p / 26), s2 = tex2D(_Scratch, float2(p.x * 0.80 - p.y * 0.60, p.x * 0.60 + p.y * 0.80) / 17 + 0.37);
            half wear = tex2D(_Wear, p / float2(200, 85) + 0.5).r;
            half lines = saturate(s1.b * (0.35 + wear) + s2.b * (0.1 + 1.1 * wear));
            float2 e = a - float2(72, 14.5); float edge = 28 - (length(max(e, 0)) + min(max(e.x, e.y), 0)); // feet in from the boards
            half cloud = s1.a * 0.6 + s2.a * 0.4;
            half snow = saturate(wear * 1.5 - 0.3 + (cloud - 0.5) * 1.6) * 0.75 + saturate(1 - edge / (0.5 + 1.6 * cloud)) * saturate(0.35 + wear) * 0.8;
            snow = saturate(snow);
            if (_RigOpen > 0.5) snow = saturate(snow + _RigFlood.z * (0.1 + 0.55 * smoothstep(0.42, 0.75, cloud * 0.6 + 0.4 * RigGrain(p * 0.11)) + 0.5 * saturate(1 - edge / 7)) * (1 - 0.45 * wear)); // (fresh snow: thinner where they've skated through it)
            half white = saturate(lines * 0.5 + snow * lerp(0.3, 0.6, saturate(dot(paint, 0.55)))); // (snow is thin: it shows as white on white, and hardly hides the paint)
            o.Slope = ((s1.rg - 0.5) * (0.25 + wear) + (s2.rg - 0.5) * wear) * 0.5;
            o.Albedo = lerp(paint * (0.93 + 0.14 * cloud), half3(0.82, 0.845, 0.87), white) * (1 + dot(o.Slope, half2(0.8, 0.6)));
            o.Normal = half3(0, 0, 1);
            o.Snow = saturate(snow + lines * 0.3);
            o.Gloss = lerp(0.9, 0.5, o.Snow);
            // the mirror picture: smeared up and down, as a rough surface does, and shaken a little by the scratches
            float2 at = IN.screenPos.xy / max(IN.screenPos.w, 1e-3) + o.Slope * 0.02;
            half4 m = 0;
            if (_MirrorReady > 0.5)
            {
                float fy = 0.009;
                [unroll] for (int j = 0; j < 5; j++) m += tex2Dlod(_MirrorTex, float4(at + float2(0, (1.5 - j) * fy), 0, 2.3 + 0.25 * j)) * 0.2;
            }
            o.Mirror = m;
            o.Alpha = 1; o.World = IN.worldPos;
        }
        ENDCG
    }
}
