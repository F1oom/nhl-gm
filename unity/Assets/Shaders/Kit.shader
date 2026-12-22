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
// On top of the base colour: stripes (hem, sleeves, socks), a band across the chest, a shoulder yoke, the
// collar, the name and number on the back, numbers on the sleeves, the crest on the
// chest, a belt and a side stripe on the breezers, laces on the boots, the woven mesh of the
// fabric (a detail normal map on the gear's UVs), and an official's stripes and a referee's armbands.
Shader "NHL/Kit"
{
    Properties
    {
        _Stripe ("Stripe", Color) = (1,1,1,1)
        _Stripe2 ("Stripe 2", Color) = (1,0.8,0,1)
        _BandsA ("Stripe bands", Vector) = (0,0,0,0)
        _BandsB ("Stripe 2 bands", Vector) = (0,0,0,0)
        _Yoke ("Yoke", Color) = (0,0,0,1)
        _YokeY ("Yoke from height (0 = none)", Float) = 0
        _Collar ("Collar", Color) = (1,1,1,1)
        _NeckY ("Neck height (0 = no collar)", Float) = 0
        _BackTex ("Name and number", 2D) = "black" {}
        _BackRect ("Back (x, y, half w, half h)", Vector) = (0,1.3,0.17,0.2)
        _SleeveTex ("Sleeve number", 2D) = "black" {}
        _SleeveRect ("Sleeve (y, half w, half h, from |x|)", Vector) = (1.45,0.06,0.05,0.22)
        _FrontTex ("Crest", 2D) = "black" {}
        _FrontRect ("Front (x, y, half w, half h)", Vector) = (0,1.25,0.13,0.13)
        _SockA ("Sock stripe bands", Vector) = (0,0,0,0)
        _SockB ("Sock stripe 2 bands", Vector) = (0,0,0,0)
        _SkinTex ("Skin", 2D) = "white" {}
        _SkinTint ("Skin tone (linear, over the texture)", Vector) = (1, 1, 1, 0)
        _EyesTex ("Eyes", 2D) = "white" {}
        _Belt ("Belt (breezers)", Color) = (0,0,0,1)
        _Side ("Side stripe (breezers; alpha 0 = none)", Color) = (0,0,0,0)
        _Laces ("Laces (boots; alpha 0 = none)", Color) = (1,1,1,0)
        _Weave ("Fabric normal map", 2D) = "bump" {}
        _Folds ("Folds of the cloth (alpha: height)", 2D) = "bump" {}
        _Fade ("How much of him is there (by a low camera)", Range(0,1)) = 1
        _WeaveTile ("Fabric tiling", Float) = 60
        _WeaveStrength ("Fabric depth", Float) = 0.6
        _VStripes ("Vertical stripes (officials)", Float) = 0
        _Arm ("Armbands (up the sleeve from, to)", Vector) = (0,0,0,0)
        _ArmColor ("Armbands", Color) = (1,0.4,0,1)
        _Chest ("Chest band (y, half height, half height with its edges)", Vector) = (0,0,0,0)
        _ChestColor ("Chest band", Color) = (0,0,0,1)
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
        fixed4 _Stripe, _Stripe2, _Yoke, _Collar, _Belt, _Side, _Laces, _ArmColor, _ChestColor;
        float4 _BandsA, _BandsB, _SockA, _SockB, _BackRect, _FrontRect, _SleeveRect, _Arm, _Chest;
        float _Fade, _YokeY, _NeckY, _WeaveTile, _WeaveStrength, _VStripes;
        sampler2D _BackTex, _FrontTex, _SleeveTex, _Weave, _Folds, _SkinTex, _EyesTex;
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
            // a shoulder yoke (under the stripes)
            if (jersey && _YokeY > 0 && p.y > _YokeY + (p.z < 0 ? 0.06 : 0.0)) c = _Yoke.rgb;
            // stripes
            bool sock = part > 2.5 && part < 3.5;
            if (jersey || sock)
            {
                float4 ba = sock ? _SockA : _BandsA, bb = sock ? _SockB : _BandsB;
                c = lerp(c, _Stripe.rgb, max(inBand(b, ba.xy), inBand(b, ba.zw)));
                c = lerp(c, _Stripe2.rgb, max(inBand(b, bb.xy), inBand(b, bb.zw)));
            }
            // an official's stripes, all the way round
            if (_VStripes > 0 && jersey) c = lerp(c, _Stripe.rgb, step(0.5, frac((part < 0.5 ? atan2(p.x, p.z) * _VStripes : atan2(IN.band.y, IN.band.z) * 12.0) / 6.2832)));
            if (part > 0.5 && jersey && _Arm.y > 0) c = lerp(c, _ArmColor.rgb, inBand(b, _Arm.xy));
            if (part < 0.5 && _Chest.z > 0)
            {
                float d = abs(p.y - _Chest.x);
                c = lerp(c, fixed3(0.86, 0.86, 0.87), step(d, _Chest.z)); c = lerp(c, _ChestColor.rgb, step(d, _Chest.y));
            }
            if (part < 0.5)
            {
                // the collar: a band round the neck, dipping in front
                if (_NeckY > 0 && p.y > _NeckY - 0.07 && length(p.xz - float2(0.0, 0.022)) < 0.105) c = _Collar.rgb;
                // the crest is sewn on with a thin white edge, so a club's blue badge shows on its blue jersey
                float2 q = (float2(-p.x, p.y) - _FrontRect.xy) / (2 * _FrontRect.zw) + 0.5; // (looking at him, his left is on the right)
                fixed4 t = p.z < 0 ? decal(_BackTex, (p.xy - _BackRect.xy) / (2 * _BackRect.zw) + 0.5) : decal(_FrontTex, q);
                if (p.z >= 0 && all(q > 0) && all(q < 1)) c = lerp(c, fixed3(0.88, 0.89, 0.9), saturate(tex2Dlod(_FrontTex, float4(q, 0, 3.5)).a * 4 - 0.6));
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
                // the breezers: a belt at the top, a stripe down the outside of each leg
                if (IN.band.y < 0.045) c = _Belt.rgb;
                if (_Side.a > 0 && IN.band.z > 0.98) c = _Side.rgb;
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
