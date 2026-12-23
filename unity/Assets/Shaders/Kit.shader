// Everything a man wears, and the man himself, in one material: his uniform, gear, skin and eyes. The game writes each
// vertex's place on the uniform into the mesh (ModelSkater.Prepare):
//   TEXCOORD2  x: distance from the hem, the cuff, the bottom of the breezers or sock, or the
//                 skate's sole (metres); y, z: per part (breezers: distance below the belt and
//                 how far round to the outside of the leg; skates: across and along the foot; sleeves:
//                 the way out from the middle of the arm); w: on his skin, how thick his beard grows
//   TEXCOORD3  the rest-pose position (x across, y up, z forward, metres) and the part (w):
//              0 the body of the jersey, 1 a sleeve, 2 the breezers, 3 a sock, 5 a skate boot, and from
//              6 up everything plain: 6 skin, 7 eyes, then the parts in ModelSkater.Parts' order
// Each part's colour and gloss come from _Slot.
// The cloth is a picture the app draws for each uniform (_Kit: src/ui/kitArt.ts), a fraction of it for each part, up the
// picture being up the man: the front of the jersey as you look at him (0.84 m across, 0.94 m from the hem up) in its top left
// corner, the back beside it, a sleeve unrolled (from the inside of the arm round the back, the outside and the front, 0.8 m from the cuff
// up) in the bottom left corner, then a sock and half a leg of the breezers (from the outside of the leg round to the inside), 0.6 m each.
// On top of it: the collar, the name and number on the back, numbers on the sleeves, the crest on the
// chest, a belt on the breezers, laces on the boots, the woven mesh of the
// fabric (a detail normal map on the gear's UVs), and an official's stripes and a referee's armbands.
Shader "NHL/Kit"
{
    Properties
    {
        _Kit ("The cloth", 2D) = "white" {}
        _KitOn ("The cloth has come", Float) = 0
        _HemY ("Hem height", Float) = 0.8
        _Stripe ("Stripe (officials)", Color) = (0,0,0,1)
        _YokeY ("Yoke from height above the hem (0 = none)", Float) = 0
        _Shoulder ("The shoulder: along the arm from the cuff, and above the hem", Vector) = (0.6, 0.6, 0, 0)
        _Collar ("Collar", Color) = (1,1,1,1)
        _CollarTrim ("Collar's edge", Color) = (1,1,1,1)
        _CrestEdge ("The crest's sewn edge (alpha 0 = none)", Color) = (0,0,0,0)
        _NeckY ("Neck height (0 = no collar)", Float) = 0
        _BackTex ("Name and number", 2D) = "black" {}
        _BackRect ("Back (x, y, half w, half h)", Vector) = (0,1.3,0.17,0.2)
        _SleeveTex ("Sleeve number", 2D) = "black" {}
        _SleeveRect ("Sleeve (y, half w, half h, from |x|)", Vector) = (1.45,0.06,0.05,0.22)
        _FrontTex ("Crest", 2D) = "black" {}
        _FrontRect ("Front (x, y, half w, half h)", Vector) = (0,1.25,0.13,0.13)
        _SkinTex ("Skin", 2D) = "white" {}
        _SkinTint ("Skin tone (linear, over the texture)", Vector) = (1, 1, 1, 0)
        _EyesTex ("Eyes", 2D) = "white" {}
        _Belt ("Belt (breezers)", Color) = (0,0,0,1)
        _Laces ("Laces (boots; alpha 0 = none)", Color) = (1,1,1,0)
        _Weave ("Fabric normal map", 2D) = "bump" {}
        _Folds ("Folds of the cloth (alpha: height)", 2D) = "bump" {}
        _Fade ("How much of him is there (by a low camera)", Range(0,1)) = 1
        _WeaveTile ("Fabric tiling", Float) = 60
        _WeaveStrength ("Fabric depth", Float) = 0.6
        _VStripes ("Vertical stripes (officials)", Float) = 0
        _Arm ("Armbands (up the sleeve from, to)", Vector) = (0,0,0,0)
        _ArmColor ("Armbands", Color) = (1,0.4,0,1)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Cull Off // (you can see up a sleeve and under a hem, and into the crook of an arm)
        CGPROGRAM
        #pragma surface surf Rig keepalpha vertex:vert addshadow noforwardadd noambient novertexlights nolightmap nodynlightmap nodirlightmap noshadowmask nometa exclude_path:deferred exclude_path:prepass
        #pragma target 3.0
        #pragma multi_compile_fragment _ NHL_FADE // (on only while somebody is part faded: Fade.cs)
        #include "Rig.cginc"
        #define SLOTS 22
        float4 _Slot[SLOTS]; // rgb in linear light, a: gloss
        fixed4 _Stripe, _Collar, _CollarTrim, _CrestEdge, _Belt, _Laces, _ArmColor;
        float4 _BackRect, _FrontRect, _SleeveRect, _Arm, _Shoulder;
        float _Fade, _KitOn, _HemY, _YokeY, _NeckY, _WeaveTile, _WeaveStrength, _VStripes;
        sampler2D _Kit, _BackTex, _FrontTex, _SleeveTex, _Weave, _Folds, _SkinTex, _EyesTex;
        float4 _SkinTint;
        struct Input { float4 band; float4 bind; float2 gearUV; float3 worldPos; }; // (not "uv...": surface shaders read those as texture names)
        void vert (inout appdata_full v, out Input o)
        {
            UNITY_INITIALIZE_OUTPUT(Input, o);
            o.band = v.texcoord2;
            o.bind = v.texcoord3;
            o.gearUV = v.texcoord.xy;
        }
        float inBand(float x, float2 r) { return step(r.x, x) * step(x, r.y) * step(0.0001, r.y - r.x); }
        fixed4 decal(sampler2D t, float2 uv) { return all(uv > 0) && all(uv < 1) ? tex2D(t, uv) : fixed4(0,0,0,0); }
        /// The cloth at a place on one part of it (0 to 1 each way), `r` being where on the picture that part is.
        fixed3 cloth(float2 q, float4 r, float2 dx, float2 dy) { return tex2Dgrad(_Kit, r.xy + clamp(q, 0.006, 0.994) * r.zw, dx * r.zw, dy * r.zw).rgb; }
        void surf (Input IN, inout RigOut o)
        {
            #ifdef NHL_FADE
            if (_Fade < 0.995) { float4 q = mul(UNITY_MATRIX_VP, float4(IN.worldPos, 1)); float2 px = floor((q.xy / q.w * 0.5 + 0.5) * _ScreenParams.xy); clip(_Fade - 0.004 - frac(52.9829189 * frac(dot(px, float2(0.06711056, 0.00583715))))); }
            #endif
            float part = IN.bind.w;
            float3 p = IN.bind.xyz;
            float b = IN.band.x;
            int slot = clamp((int)(part + 0.5), 0, SLOTS - 1);
            fixed3 c = _Slot[slot].rgb;
            bool jersey = part < 1.5;
            // the cloth (its gradients are taken out here, where every pixel does the same)
            float4 bx = ddx(IN.band), by = ddy(IN.band); float3 px3 = ddx(p), py3 = ddy(p);
            if (_KitOn > 0.5 && part < 3.5)
            {
                float down = b - _Shoulder.x + _Shoulder.y; // (how high a place on the sleeve is with the arm hanging)
                if (part < 0.5 || (jersey && _YokeY > 0 && down > _YokeY)) // (over the yoke's edge the sleeves go on from the shoulders)
                {
                    bool back = p.z < 0, arm = part > 0.5; const float2 k = 1 / float2(0.84, 0.94);
                    float2 q = arm ? float2(0.03, down * k.y) : float2((back ? p.x : -p.x) * k.x + 0.5, (p.y - _HemY) * k.y);
                    c = cloth(q, float4(back ? 0.5 : 0, 0.4375, 0.5, 0.5625), arm ? float2(0, bx.x * k.y) : px3.xy * k, arm ? float2(0, by.x * k.y) : py3.xy * k);
                }
                else if (jersey)
                {
                    float2 w = IN.band.yz; float round = 1 / (6.2832 * max(length(w), 0.02)); // (0.5: the outside of the arm, 0.75 the front)
                    c = cloth(float2(atan2(w.x, w.y) / 6.2832 + 0.5, b / 0.8), float4(0, 0, 0.5, 0.4375), float2(length(bx.yz) * round, bx.x / 0.8), float2(length(by.yz) * round, by.x / 0.8));
                }
                else if (part < 2.5) c = cloth(float2(acos(clamp(IN.band.z, -1, 1)) / 3.1416, b / 0.6), float4(0.625, 0, 0.25, 0.4375), float2(length(px3) * 3, bx.x / 0.6), float2(length(py3) * 3, by.x / 0.6));
                else c = cloth(float2(0.5, b / 0.6), float4(0.5, 0, 0.0625, 0.4375), float2(0, bx.x / 0.6), float2(0, by.x / 0.6));
            }
            // an official's stripes, all the way round
            if (_VStripes > 0 && jersey) c = lerp(c, _Stripe.rgb, step(0.5, frac((part < 0.5 ? atan2(p.x, p.z) * _VStripes : atan2(IN.band.y, IN.band.z) * 12.0) / 6.2832)));
            if (part > 0.5 && jersey && _Arm.y > 0) c = lerp(c, _ArmColor.rgb, inBand(b, _Arm.xy));
            if (part < 0.5)
            {
                // the collar: a band round the neck, dipping in front
                float neck = length(p.xz - float2(0.0, 0.022));
                if (_NeckY > 0 && p.y > _NeckY - 0.07 && neck < 0.11) c = neck < 0.099 ? _Collar.rgb : _CollarTrim.rgb;
                // the crest, sewn on with a thin edge where it needs one (a blue badge on a blue jersey)
                float2 q = (float2(-p.x, p.y) - _FrontRect.xy) / (2 * _FrontRect.zw) + 0.5; // (looking at him, his left is on the right)
                fixed4 t = p.z < 0 ? decal(_BackTex, (p.xy - _BackRect.xy) / (2 * _BackRect.zw) + 0.5) : decal(_FrontTex, q);
                if (p.z >= 0 && all(q > 0) && all(q < 1)) c = lerp(c, _CrestEdge.rgb, _CrestEdge.a * saturate(tex2Dlod(_FrontTex, float4(q, 0, 3.5)).a * 4 - 0.6));
                c = lerp(c, t.rgb, t.a);
            }
            else if (part < 1.5 && abs(p.x) > _SleeveRect.w)
            {
                // the number on the outside of each sleeve, near the shoulder
                float u = p.x > 0 ? p.z : -p.z;
                fixed4 t = decal(_SleeveTex, float2(u / (2 * _SleeveRect.y) + 0.5, (p.y - _SleeveRect.x) / (2 * _SleeveRect.z) + 0.5));
                c = lerp(c, t.rgb, t.a);
            }
            else if (part > 1.5 && part < 2.5)
            {
                // the breezers' belt
                if (IN.band.y < 0.045) c = _Belt.rgb;
            }
            else if (part > 4.5 && part < 5.5 && _Laces.a > 0)
            {
                // the boots: criss-cross laces up the front
                float across = abs(IN.band.y), fwd = IN.band.z;
                if (fwd > -0.03 && across < 0.021 && b > 0.13 && b < 0.215 && frac(b * 55 + across * 30) < 0.4) c = _Laces.rgb;
            }
            else if (part > 5.5 && part < 6.5) {
                c = tex2D(_SkinTex, IN.gearUV).rgb * _SkinTint.rgb;
                // his beard (or none), thinning out at its edges
                float hairs = tex2D(_Folds, IN.gearUV * 23.0).a, grown = smoothstep(0.35, 0.75, IN.band.w + (hairs - 0.35) * 0.45) * step(0.02, IN.band.w);
                c = lerp(c, _Slot[8].rgb * (0.75 + 0.6 * hairs), grown * 0.92);
            }
            else if (part > 6.5 && part < 7.5) c = tex2D(_EyesTex, IN.gearUV).rgb * _Slot[7].rgb;
            o.Albedo = c;
            o.World = IN.worldPos;
            o.Cloth = part < 3.5 ? 1 : 0;
            if (part < 3.5)
            {
                // the woven mesh of the fabric
                float3 n = tex2D(_Weave, IN.gearUV * _WeaveTile).xyz * 2 - 1;
                n.xy *= (part > 1.5 ? 0.5 : 1.0) * _WeaveStrength;
                // the creases it hangs in: most in the sweater, least in the breezers' padding
                float deep = part < 1.5 ? 0.75 : part < 2.5 ? 0.35 : 0.25;
                fixed4 fold = tex2D(_Folds, IN.gearUV * float2(1.7, 1.05) + part * 0.31);
                n.xy += (fold.xy * 2 - 1) * deep;
                o.Albedo *= lerp(1.0, 0.80 + 0.34 * saturate(fold.a * 1.5), deep);
                o.Normal = normalize(n);
            }
            o.Smoothness = _Slot[slot].a;
            o.Metallic = slot == 15 ? 0.9 : 0; // the skate blades, a goalie's cage
            o.Alpha = 1;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
