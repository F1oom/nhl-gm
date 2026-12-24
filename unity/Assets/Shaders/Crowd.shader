// The fans in the nearer rows, drawn many at a time. Each is one of four bodies in clothes, in whatever pose Crowd.cginc says he's
// in, with his own colours, face, hair and hat. There are thousands, so this is one plain pass with the light (Rig.cginc) worked
// out at the corners. The far rows are CrowdFar.shader's flat pictures of the same people.
Shader "NHL/Crowd"
{
    Properties { _Places ("Places", 2D) = "black" {} _Norms ("Normals", 2D) = "black" {} _Faces ("Faces", 2D) = "white" {} }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            Cull Off // (some are mirrored, and you can see up a sleeve)
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap nolodfade
            #pragma target 3.5
            #include "Crowd.cginc"
            sampler2D_float _Places; sampler2D _Norms, _Faces; float _Step; // (a pose's height in the texture)
            struct a2v { float4 vertex : POSITION; float4 color : COLOR; float4 uv : TEXCOORD0; float2 at : TEXCOORD1; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct v2f
            {
                float4 pos : SV_POSITION; half3 c : TEXCOORD0; half3 second : TEXCOORD1; half3 light : TEXCOORD2;
                float4 uv : TEXCOORD3;               // u, v, how far it faces front (a head), his own number (0.05 to 0.95) + the one on his jersey
                // (the rest is the same all over a part, but not marked "nointerpolation": the web on Windows imitates that with a geometry
                // shader, which made the crowd ten times dearer on a small graphics chip)
                half4 what : TEXCOORD4; // the part, what he wears (0 plain, 1 a club sweater, 2 an open jacket), which jersey, beard
                half4 who : TEXCOORD5;  // where his face is in the picture; how light he is; his back (1) or front
            };
            float3 Place(float2 at, float pose) { return tex2Dlod(_Places, float4(at.x, at.y + pose * _Step, 0, 0)).xyz; }
            v2f vert (a2v v)
            {
                v2f o; UNITY_SETUP_INSTANCE_ID(v);
                float4 fa = UNITY_ACCESS_INSTANCED_PROP(Props, _FanA), fb = UNITY_ACCESS_INSTANCED_PROP(Props, _FanB), fc = UNITY_ACCESS_INSTANCED_PROP(Props, _FanC);
                float part = v.uv.z, opt = v.uv.w, side = floor(fa.w * 0.5), me = fa.w - side * 2; FanPose f = Pose(UNITY_ACCESS_INSTANCED_PROP(Props, _FanP), me);
                UNITY_BRANCH if (f.gone > 0.5 || InTheWay(float3(unity_ObjectToWorld._m03, unity_ObjectToWorld._m13, unity_ObjectToWorld._m23)) || opt > 0.5 && !Bit(fc.y, opt)) { UNITY_INITIALIZE_OUTPUT(v2f, o); o.pos = float4(0, 0, -2, 1); return o; } // (what he hasn't got is folded away to nothing)
                float3 p = Place(v.at, f.b); UNITY_BRANCH if (f.s < 0.99) p = lerp(Place(v.at, f.a), p, f.s);
                float np = f.s > 0.5 ? f.b : f.a;
                UNITY_BRANCH if (f.act > 0) { p = lerp(p, lerp(Place(v.at, f.c), Place(v.at, f.d), f.q), f.act); if (f.act > 0.5) np = f.q > 0.5 ? f.d : f.c; }
                float3 n = tex2Dlod(_Norms, float4(v.at.x, v.at.y + np * _Step, 0, 0)).xyz * 2 - 1;
                if (part > 5.5 && part < 6.5 && (Bit(fc.y, 3) || Bit(fc.y, 4))) p -= n * 0.024; // (hair is pressed flat under a hat)
                bool parka = Bit(fc.y, 12) > 0.5; if (parka && part < 1.5) p += n * 0.026; // (a thick coat)
                p.y += f.hop; p.x += sin(_Time.y * 1.1 + me * 40) * 0.008 * p.y;
                float flip = 1 - 2 * Bit(fc.y, 8); p.x *= flip; n.x *= flip;
                float3 w = mul(unity_ObjectToWorld, float4(p, 1)).xyz; n = normalize(mul((float3x3)unity_ObjectToWorld, n));
                float hat = floor(fc.x / 16 + 0.001), second = fc.x - hat * 16; int face = (int)(fb.x + 0.5);
                half3 skin = _Skins[face].rgb * fb.w, hair = _Hairs[(int)(fb.y + 0.5)].rgb, two = _Cloth[(int)(second + 0.5)].rgb, cap = _Cloth[(int)(hat + 0.5)].rgb;
                half3 c = part < 1.5 ? fa.rgb : part < 2.5 && Bit(fc.y, 13) ? (frac(me * 17) < 0.5 ? cap : half3(0.03, 0.03, 0.035)) : part < 3.5 ? skin : part < 4.5 ? _Pants[(int)(fb.z + 0.5)].rgb : part < 5.5 ? (frac(me * 31) < 0.45 ? half3(0.4, 0.4, 0.4) : half3(0.02, 0.018, 0.016)) : part < 6.5 ? hair
                    : part < 7.5 ? cap : part < 8.5 ? (abs(opt - 3) < 0.5 ? cap : two) : part < 9.5 ? cap : part < 10.5 ? half3(0.75, 0.75, 0.75) : part < 11.5 ? half3(0.01, 0.01, 0.012) : half3(1.4, 1.8, 2.4);
                o.c = c; o.second = part > 9.5 && part < 10.5 ? half3(0.5, 0.02, 0.02) : two; o.light = RigLight(w, n, _WorldSpaceLightPos0.xyz, 1) * v.color.r;
                if (part > 11.5) o.light = 0.35;
                float number = floor(fc.w / 16 + 0.001), kit = fc.w - number * 16;
                o.uv = float4(v.uv.xy, v.color.g, number + 0.05 + 0.9 * me); o.what = half4(part, parka ? 4 : Bit(fc.y, 9) + 2 * Bit(fc.y, 10), kit, Bit(fc.y, 11));
                o.who = half4(face % 6, face / 6, fb.w, 0);
                if (part < 0.5)
                {
                    float back = v.uv.x > 2; o.uv.x = (v.uv.x - 4 * back) * flip; o.who.w = back; // (a crest and a number read the right way round)
                    if (o.what.y == 1 && _WearCells.w > 0.5) { o.c = _WearEdge[(int)(kit + 0.5)].rgb; o.second = _WearInk[(int)(kit + 0.5)].rgb; } // (the picture has the rest)
                }
                if (part > 2.5 && part < 3.5) o.second = hair;
                o.pos = mul(UNITY_MATRIX_VP, float4(w, 1)); return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                half3 c = i.c; float u = i.uv.x, v = i.uv.y, number = floor(i.uv.w), me = (i.uv.w - number - 0.05) / 0.9; half part = i.what.x, wear = i.what.y;
                float2 dx = ddx(i.uv.xy), dy = ddy(i.uv.xy); bool jersey = wear > 0.5 && wear < 1.5 && _WearCells.w > 0.5;
                if (part < 0.5)
                {
                    bool back = i.who.w > 0.5; if (back) u = -u; // (read from behind)
                    if (jersey)
                    {
                        float2 k = float2(WEAR_ACROSS * _WearCells.x, _WearCells.y / 1.12); half3 cloth = tex2Dgrad(_Wear, WearUV(WearAt(0, u, back, v), i.what.z), dx * k, dy * k).rgb;
                        if (back)
                        {
                            float tens = floor(number / 10 + 0.01), two = tens > 0.5, at = (u / 0.115 + 0.5 * (1 + two)), d = floor(at); float2 q = float2(at - d, (v - 0.40) / 0.34);
                            if (d >= 0 && d <= two && q.y > 0 && q.y < 1)
                            {
                                float n = two > 0.5 && d < 0.5 ? tens : number - tens * 10; float2 g = float2(0.1 / 0.115, _WearCells.z / 0.34);
                                half2 t = tex2Dgrad(_Wear, float2((n + clamp(q.x, 0.02, 0.98)) * 0.1, clamp(q.y, 0.02, 0.98) * _WearCells.z), dx * g, dy * g).rg; cloth = lerp(cloth, i.c, saturate(t.r + t.g)); cloth = lerp(cloth, i.second, t.r);
                            }
                        }
                        c = cloth;
                    }
                    else if (wear > 3.5)
                    {
                        // quilted in bands, with a zip up the front and a yoke in the second colour on some
                        half band = abs(frac(v * 7.5) - 0.5) * 2, near = saturate(1.5 - (abs(dx.y) + abs(dy.y)) * 14); c *= lerp(0.9, 0.72 + 0.36 * sqrt(saturate(1 - band * band * 0.96)), near); if (frac(me * 53) < 0.4 && v > 0.72) c = lerp(c, i.second, 0.9);
                        if (!back) c = lerp(c, c * 0.3 + 0.03, step(abs(u), 0.007));
                    }
                    else if (wear > 1.5 && !back) c = lerp(c, i.second, step(abs(u), 0.05 + 0.02 * v)); // the shirt under an open jacket
                }
                else if (part < 1.5) { if (wear > 3.5) { half band = abs(frac(v * 7) - 0.5) * 2; c *= lerp(0.9, 0.72 + 0.36 * sqrt(saturate(1 - band * band * 0.96)), saturate(1.5 - (abs(dx.y) + abs(dy.y)) * 14)); } if (jersey) c = tex2Dgrad(_Wear, WearUV(WearAt(1, 0, 0, v), i.what.z), float2(0, dx.y * _WearCells.y), float2(0, dy.y * _WearCells.y)).rgb; }
                else if (part > 2.5 && part < 3.5)
                {
                    float2 q = clamp(float2(u, v), 0.02, 0.98); half3 t = tex2Dgrad(_Faces, float2((i.who.x + q.x) / 6, (i.who.y + q.y) / 2), ddx(float2(u / 6, v / 2)), ddy(float2(u / 6, v / 2))).rgb * i.who.z;
                    c = lerp(c, t, i.uv.z);
                    // a beard: the jaw, round the mouth
                    float side = abs(u - 0.5), jaw = smoothstep(0.37, 0.32, v - max(0, side - 0.15) * 1.6) * smoothstep(0.05, 0.10, v) * smoothstep(0.75, 1.15, length(float2(side / 0.11, (v - 0.283) / 0.04)));
                    c = lerp(c, i.second * 0.9, jaw * 0.7 * i.what.w * i.uv.z);
                }
                else if (part > 8.5 && part < 9.5) c = lerp(c, i.second, step(0.5, frac(v * 9)));
                else if (part > 9.5 && part < 10.5) c = lerp(c, i.second, step(0.5, me));
                return half4(min(max(c, 0), 3) * clamp(i.light, 0, 2.5), 1); // (at the edge of a fan the browser carries the colour on past its ends: without this, a pixel here and there shone)
            }
            ENDCG
        }
    }
}
