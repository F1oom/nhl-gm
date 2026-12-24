// The fans in the far rows: each a flat picture that turns to the camera. The pictures are taken as the arena loads (Scripts/Crowd.cs,
// with CrowdShot.shader), of the same people in the same poses, from five sides. They hold how much of each spot is shirt (red),
// skin (green) and hair or trousers (blue: hair above his chest, trousers below), not its colour, so one picture does for every colour
// a fan can wear; a second set says which place on a jersey each spot is, so it does for every jersey too.
Shader "NHL/CrowdFar"
{
    Properties { _Shots ("Pictures", 2D) = "black" {} _Places ("Places on the jersey", 2D) = "black" {} }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="AlphaTest" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            Cull Off AlphaToMask On
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap nolodfade
            #pragma target 3.5
            #include "Crowd.cginc"
            sampler2D _Shots, _Places; float4 _Cell, _Frame; // _Cell: a picture's size in the sheet, and how many across; _Frame: half its width in metres, its foot and its top
            struct a2v { float4 vertex : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; half3 shirt : TEXCOORD1; half3 skin : TEXCOORD2; half3 pants : TEXCOORD3; half3 hair : TEXCOORD4; half4 ink : TEXCOORD5; float3 up : TEXCOORD6; half3 light : TEXCOORD7; half air : TEXCOORD8; }; // (ink: his number's colour, 1 in a jersey; up: how high above his chest, which jersey, how small it looks)
            v2f vert (a2v v)
            {
                v2f o; UNITY_SETUP_INSTANCE_ID(v);
                float4 fa = UNITY_ACCESS_INSTANCED_PROP(Props, _FanA), fb = UNITY_ACCESS_INSTANCED_PROP(Props, _FanB), fc = UNITY_ACCESS_INSTANCED_PROP(Props, _FanC);
                FanPose f = Pose(UNITY_ACCESS_INSTANCED_PROP(Props, _FanP), fmod(fa.w, 2)); float pose = f.act > 0.5 ? (f.q > 0.5 ? f.d : f.c) : f.s > 0.5 ? f.b : f.a;
                float4x4 m = unity_ObjectToWorld; float3 at = float3(m._m03, m._m13, m._m23), fwd = float3(m._m02, m._m12, m._m22), side = float3(m._m00, m._m10, m._m20); float size = length(fwd); fwd /= size; side /= size;
                float3 to = _WorldSpaceCameraPos - at; to.y = 0; to = normalize(to + float3(1e-4, 0, 0));
                float mirrored = 1 - 2 * Bit(fc.y, 8), turn = atan2(dot(to, side), dot(to, fwd)) * mirrored, view = floor(abs(turn) / 0.7853982 + 0.5), flip = mirrored * (turn < 0 ? -1 : 1);
                bool sits = pose < 8.5; float top = sits ? 1.52 : _Frame.z; float2 q = float2(v.vertex.x, lerp(_Frame.y, top, v.vertex.y));
                float3 right = cross(float3(0, 1, 0), -to), w = at + (right * (q.x * 2 * _Frame.x) + float3(0, q.y + f.hop, 0)) * size;
                if (f.gone > 0.5 || InTheWay(at)) w = at;
                float cell = (fc.z * 18 + pose) * 5 + view, row = floor((cell + 0.5) / _Cell.z), col = cell - row * _Cell.z;
                o.uv = float2((col + 0.5 + q.x * flip) * _Cell.x, (row + (q.y - _Frame.y) / (_Frame.z - _Frame.y)) * _Cell.y);
                half3 light = RigLight(w, normalize(to * 0.8 + float3(0, 0.75, 0)), _WorldSpaceLightPos0.xyz, 1);
                bool hat = Bit(fc.y, 3) || Bit(fc.y, 4); float h = floor(fc.x / 16 + 0.001);
                o.shirt = fa.rgb * light; o.light = light; o.up.x = q.y - (sits ? 0.86 : 1.2); o.skin = _Skins[(int)(fb.x + 0.5)].rgb * fb.w * light; o.pants = _Pants[(int)(fb.z + 0.5)].rgb * light; o.hair = (hat ? _Cloth[(int)(h + 0.5)].rgb : _Hairs[(int)(fb.y + 0.5)].rgb) * light;
                o.pos = mul(UNITY_MATRIX_VP, float4(w, 1)); o.air = 1 - exp(-distance(w, _WorldSpaceCameraPos) * _RigAir.w);
                float kit = fmod(fc.w + 0.01, 16) - 0.01; o.ink = half4(_WearInk[(int)(kit + 0.5)].rgb * light, Bit(fc.y, 9) * step(0.5, _WearCells.w));
                o.up.y = kit; o.up.z = clamp(log2(530 * 2 * o.pos.w / (size * abs(UNITY_MATRIX_P._m11) * _ScreenParams.y)), 0, 4); // (a jersey's 530 pixels a metre in its picture)
                return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                half4 t = tex2D(_Shots, i.uv); half there = dot(t, 1), a = saturate((there - 0.24) / max(fwidth(there), 0.05) + 0.5);
                clip(a - 0.1); half3 shirt = i.shirt;
                if (i.ink.a > 0.5)
                {
                    // (between a sleeve and the body it's a mix of the two places, which is still somewhere on the jersey)
                    half4 p = tex2D(_Places, i.uv); float2 q = p.rg / max(p.b, 0.02); shirt = tex2Dlod(_Wear, float4(WearUV(q, i.up.y), 0, i.up.z)).rgb * i.light;
                    shirt = lerp(shirt, i.ink.rgb, 0.6 * step(abs(q.x - 0.78125), 0.08) * step(abs(q.y - 0.51), 0.13)); // (a number, from too far to read)
                }
                half3 c = shirt * t.r + i.skin * t.g + (i.up.x > 0 ? i.hair : i.pants) * t.b;
                return half4(_RigOpen > 0.5 ? lerp(c, _RigAir.rgb, i.air) : c, a);
            }
            ENDCG
        }
    }
}
