// The fans in the nearer rows, drawn many at a time. Each is one of four bodies in clothes, in whatever pose Crowd.cginc says he's
// in, with his own colours, face, hair and hat. There are thousands, so this is one plain pass with the light (Rig.cginc) worked
// out at the corners. The far rows are CrowdFar.shader's flat pictures of the same people.
Shader "NHL/Crowd"
{
    Properties { _Places ("Places", 2D) = "black" {} _Norms ("Normals", 2D) = "black" {} _Faces ("Faces", 2D) = "white" {} _CrestH ("Home crest", 2D) = "black" {} _CrestA ("Away crest", 2D) = "black" {} }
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
            sampler2D_float _Places; sampler2D _Norms, _Faces, _CrestH, _CrestA; float _Step; // (a pose's height in the texture)
            struct a2v { float4 vertex : POSITION; float4 color : COLOR; float4 uv : TEXCOORD0; float2 at : TEXCOORD1; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct v2f
            {
                float4 pos : SV_POSITION; half3 c : TEXCOORD0; half3 second : TEXCOORD1; half3 light : TEXCOORD2;
                float4 uv : TEXCOORD3;               // u, v, how far it faces front (a head), his own number
                // (the rest is the same all over a part, but not marked "nointerpolation": the web on Windows imitates that with a geometry
                // shader, which made the crowd ten times dearer on a small graphics chip)
                half4 what : TEXCOORD4; // the part, what he wears (0 plain, 1 a club sweater, 2 an open jacket), side, beard
                half4 who : TEXCOORD5;  // where his face is in the picture; his hair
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
                p.y += f.hop; p.x += sin(_Time.y * 1.1 + me * 40) * 0.008 * p.y;
                float flip = 1 - 2 * Bit(fc.y, 8); p.x *= flip; n.x *= flip;
                float3 w = mul(unity_ObjectToWorld, float4(p, 1)).xyz; n = normalize(mul((float3x3)unity_ObjectToWorld, n));
                float hat = floor(fc.x / 16 + 0.001), second = fc.x - hat * 16; int face = (int)(fb.x + 0.5);
                half3 skin = _Skins[face].rgb * fb.w, hair = _Hairs[(int)(fb.y + 0.5)].rgb, two = _Cloth[(int)(second + 0.5)].rgb, cap = _Cloth[(int)(hat + 0.5)].rgb;
                half3 c = part < 1.5 ? fa.rgb : part < 3.5 ? skin : part < 4.5 ? _Pants[(int)(fb.z + 0.5)].rgb : part < 5.5 ? (frac(me * 31) < 0.45 ? half3(0.4, 0.4, 0.4) : half3(0.02, 0.018, 0.016)) : part < 6.5 ? hair
                    : part < 7.5 ? cap : part < 8.5 ? (abs(opt - 3) < 0.5 ? cap : two) : part < 9.5 ? cap : part < 10.5 ? half3(0.75, 0.75, 0.75) : part < 11.5 ? half3(0.01, 0.01, 0.012) : half3(1.4, 1.8, 2.4);
                o.c = c; o.second = part > 9.5 && part < 10.5 ? half3(0.5, 0.02, 0.02) : two; o.light = RigLight(w, n, _WorldSpaceLightPos0.xyz, 1) * v.color.r;
                if (part > 11.5) o.light = 0.35;
                o.uv = float4(v.uv.xy, v.color.g, me); o.what = half4(part, Bit(fc.y, 9) + 2 * Bit(fc.y, 10), side, Bit(fc.y, 11));
                o.who = half4(face % 6, face / 6, fb.w, 0); if (part < 0.5) { float mid = v.uv.x > 2 ? 4 : 0; o.uv.x = mid + (v.uv.x - mid) * flip; } // (a crest and a number read the right way round)
                if (part > 2.5 && part < 3.5) o.second = hair;
                o.pos = mul(UNITY_MATRIX_VP, float4(w, 1)); return o;
            }
            // block figures three wide and five high, a row at a time from the top
            float Figure(float2 p, int n)
            {
                if (p.x < 0 || p.x >= 1 || p.y < 0 || p.y >= 1) return 0;
                const float rows[10] = { 31599, 11415, 29671, 29647, 23497, 31183, 31215, 29257, 31727, 31695 };
                float k = floor((1 - p.y) * 5) * 3 + floor(p.x * 3); return fmod(floor(rows[n] / exp2(14 - k)), 2);
            }
            half4 frag (v2f i) : SV_Target
            {
                half3 c = i.c; float u = i.uv.x, v = i.uv.y, me = i.uv.w; half part = i.what.x, wear = i.what.y;
                if (part < 0.5)
                {
                    bool back = u > 2; if (back) u = 4 - u; // (read from behind)
                    if (wear > 0.5 && wear < 1.5)
                    {
                        c = lerp(c, i.second, max(step(0.09, v) * step(v, 0.17), step(0.20, v) * step(v, 0.225)));
                        if (back) { float2 q = float2(u / 0.26 + 0.5, (v - 0.40) / 0.32); float cell = q.x * 2, d = floor(cell); c = lerp(c, i.second, Figure(float2((frac(cell) - 0.12) / 0.76, q.y), (int)(frac(me * (71 + 46 * d)) * 9.99)) * step(0, d) * step(d, 1)); }
                        else { float2 q = float2(u / 0.24 + 0.5, (v - 0.44) / 0.34); half4 t = i.what.z < 1.5 ? tex2D(_CrestH, q) : tex2D(_CrestA, q); half2 in_ = step(0, q) * step(q, 1); c = lerp(c, t.rgb, t.a * in_.x * in_.y); }
                    }
                    else if (wear > 1.5 && !back) c = lerp(c, i.second, step(abs(u), 0.05 + 0.02 * v)); // the shirt under an open jacket
                }
                else if (part < 1.5) { if (wear > 0.5 && wear < 1.5) c = lerp(c, i.second, max(step(0.62, v) * step(v, 0.70), step(0.73, v) * step(v, 0.76))); }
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
