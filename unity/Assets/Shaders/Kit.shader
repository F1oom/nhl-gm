// Everything a man wears, and the man himself, in one material: his uniform, gear, skin and eyes. The game writes each
// vertex's place on the uniform into the mesh (ModelSkater.Prepare):
//   TEXCOORD2  x: distance from the hem, the cuff, the bottom of the breezers or sock, or the
//                 skate's sole (metres); y, z: per part (breezers: distance below the belt and
//                 how far round to the outside of the leg; skates: across and along the foot)
//   TEXCOORD3  the rest-pose position (x across, y up, z forward, metres) and the part (w):
//              0 the body of the jersey, 1 a sleeve, 2 the breezers, 3 a sock, 5 a skate boot, and from
//              6 up everything plain: 6 skin, 7 eyes, then the parts in ModelSkater.Parts' order
// Each part's colour and gloss come from _Slot.
// On top of the base colour: stripes (hem, sleeves, socks), a shoulder yoke, the V-neck
// collar trim, the name and number on the back, numbers on the sleeves, the crest on the
// chest, a belt and a side stripe on the breezers, laces on the boots, the woven mesh of the
// fabric (a detail normal map on the gear's UVs), and an official's stripes.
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
        _EyesTex ("Eyes", 2D) = "white" {}
        _Belt ("Belt (breezers)", Color) = (0,0,0,1)
        _Side ("Side stripe (breezers; alpha 0 = none)", Color) = (0,0,0,0)
        _Laces ("Laces (boots; alpha 0 = none)", Color) = (1,1,1,0)
        _Weave ("Fabric normal map", 2D) = "bump" {}
        _WeaveTile ("Fabric tiling", Float) = 60
        _WeaveStrength ("Fabric depth", Float) = 0.6
        _VStripes ("Vertical stripes (officials)", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        CGPROGRAM
        #pragma surface surf Rig keepalpha vertex:vert addshadow noforwardadd noambient novertexlights nolightmap nodynlightmap nodirlightmap noshadowmask nometa exclude_path:deferred exclude_path:prepass
        #pragma target 3.0
        #include "Rig.cginc"
        #define SLOTS 18
        float4 _Slot[SLOTS]; // rgb in linear light, a: gloss
        fixed4 _Stripe, _Stripe2, _Yoke, _Collar, _Belt, _Side, _Laces;
        float4 _BandsA, _BandsB, _SockA, _SockB, _BackRect, _FrontRect, _SleeveRect;
        float _YokeY, _NeckY, _WeaveTile, _WeaveStrength, _VStripes;
        sampler2D _BackTex, _FrontTex, _SleeveTex, _Weave, _SkinTex, _EyesTex;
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
            float part = IN.bind.w;
            float3 p = IN.bind.xyz;
            float b = IN.band.x;
            int slot = clamp((int)(part + 0.5), 0, SLOTS - 1);
            fixed3 c = _Slot[slot].rgb;
            bool jersey = part < 1.5;
            // a shoulder yoke (under the stripes)
            if (jersey && _YokeY > 0 && p.y > _YokeY) c = _Yoke.rgb;
            // stripes
            bool sock = part > 2.5 && part < 3.5;
            if (jersey || sock)
            {
                float4 ba = sock ? _SockA : _BandsA, bb = sock ? _SockB : _BandsB;
                c = lerp(c, _Stripe.rgb, max(inBand(b, ba.xy), inBand(b, ba.zw)));
                c = lerp(c, _Stripe2.rgb, max(inBand(b, bb.xy), inBand(b, bb.zw)));
            }
            // an official's stripes, all the way round
            if (_VStripes > 0 && jersey) c = lerp(c, _Stripe.rgb, step(0.5, frac(atan2(p.x, p.z) / 6.2832 * _VStripes)));
            if (part < 0.5)
            {
                // the V-neck collar trim
                if (_NeckY > 0 && p.z > 0)
                {
                    float v0 = _NeckY - 0.14;
                    float edge = abs(abs(p.x) - (p.y - v0) * 0.75);
                    if (p.y > v0 && edge < 0.016) c = _Collar.rgb;
                }
                fixed4 t = p.z < 0 ? decal(_BackTex, (p.xy - _BackRect.xy) / (2 * _BackRect.zw) + 0.5) : decal(_FrontTex, (p.xy - _FrontRect.xy) / (2 * _FrontRect.zw) + 0.5);
                // the crest is sewn on with a thin white edge, so a club's blue badge shows on its blue jersey
                float2 q = (p.xy - _FrontRect.xy) / (2 * _FrontRect.zw) + 0.5;
                if (p.z >= 0 && all(q > 0) && all(q < 1)) c = lerp(c, fixed3(0.88, 0.89, 0.9), saturate(tex2Dlod(_FrontTex, float4(q, 0, 3.5)).a * 4 - 0.6));
                c = lerp(c, t.rgb, t.a);
            }
            else if (part < 1.5 && abs(p.x) > _SleeveRect.w)
            {
                // the number on the outside of each sleeve, near the shoulder
                float u = p.x > 0 ? -p.z : p.z;
                fixed4 t = decal(_SleeveTex, float2(u / (2 * _SleeveRect.y) + 0.5, (p.y - _SleeveRect.x) / (2 * _SleeveRect.z) + 0.5));
                c = lerp(c, t.rgb, t.a);
            }
            else if (part > 1.5 && part < 2.5)
            {
                // the breezers: a belt at the top, a stripe down the outside of each leg
                if (IN.band.y < 0.045) c = _Belt.rgb;
                if (_Side.a > 0 && IN.band.z > 0.82) c = _Side.rgb;
            }
            else if (part > 4.5 && part < 5.5 && _Laces.a > 0)
            {
                // the boots: criss-cross laces up the front
                float across = abs(IN.band.y), fwd = IN.band.z;
                if (fwd > 0.015 && across < 0.024 && b > 0.05 && b < 0.17 && frac(b * 55 + across * 30) < 0.4) c = _Laces.rgb;
            }
            else if (part > 5.5 && part < 6.5) c = tex2D(_SkinTex, IN.gearUV).rgb;
            else if (part > 6.5 && part < 7.5) c = tex2D(_EyesTex, IN.gearUV).rgb;
            o.Albedo = c;
            o.World = IN.worldPos;
            o.Cloth = part < 3.5 ? 1 : 0;
            if (part < 3.5)
            {
                // the woven mesh of the fabric
                float3 n = tex2D(_Weave, IN.gearUV * _WeaveTile).xyz * 2 - 1;
                n.xy *= (part > 1.5 ? 0.5 : 1.0) * _WeaveStrength;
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
