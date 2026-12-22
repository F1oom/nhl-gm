// The broadcast look, after the scene renders in HDR: bloom from the arena lights and LED
// boards (a threshold, a chain of downsamples, then tent upsamples added back), filmic
// (ACES) tone mapping with an exposure, a touch of contrast and saturation, and a
// vignette.
Shader "Hidden/NHL/PostFX"
{
    Properties { _MainTex ("", 2D) = "black" {} }
    CGINCLUDE
    #include "UnityCG.cginc"
    sampler2D _MainTex; float4 _MainTex_TexelSize;
    sampler2D _Bloom;
    float _Threshold, _Knee, _BloomIntensity, _Exposure, _Contrast, _Saturation, _Vignette;
    float4 _Tint;
    struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; };
    v2f vert (appdata_img v) { v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.uv = v.texcoord; return o; }
    half3 box4 (float2 uv, float d)
    {
        float4 o = _MainTex_TexelSize.xyxy * float4(-d, -d, d, d);
        return (tex2D(_MainTex, uv + o.xy).rgb + tex2D(_MainTex, uv + o.zy).rgb + tex2D(_MainTex, uv + o.xw).rgb + tex2D(_MainTex, uv + o.zw).rgb) * 0.25;
    }
    half3 aces (half3 x)
    {
        const half a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
        return saturate((x * (a * x + b)) / (x * (c * x + d) + e));
    }
    ENDCG
    SubShader
    {
        Cull Off ZWrite Off ZTest Always
        // 0: prefilter: keep what's brighter than the threshold (with a soft knee)
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            half4 frag (v2f i) : SV_Target
            {
                half3 c = min(max(box4(i.uv, 1), 0), 60); // (one bad pixel would spread over the whole picture)
                half br = max(c.r, max(c.g, c.b));
                half soft = clamp(br - _Threshold + _Knee, 0, 2 * _Knee);
                soft = soft * soft / (4 * _Knee + 1e-4);
                half w = max(soft, br - _Threshold) / max(br, 1e-4);
                return half4(c * w, 1);
            }
            ENDCG
        }
        // 1: downsample
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            half4 frag (v2f i) : SV_Target { return half4(box4(i.uv, 1), 1); }
            ENDCG
        }
        // 2: upsample, added onto the level above
        Pass
        {
            Blend One One
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            half4 frag (v2f i) : SV_Target { return half4(box4(i.uv, 0.5), 1); }
            ENDCG
        }
        // 3: composite: bloom, exposure, filmic curve, grade, vignette
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            half4 frag (v2f i) : SV_Target
            {
                half3 c = tex2D(_MainTex, i.uv).rgb + tex2D(_Bloom, i.uv).rgb * _BloomIntensity;
                c = aces(c * _Exposure) * _Tint.rgb;
                half l = dot(c, half3(0.2126, 0.7152, 0.0722));
                c = lerp(l.xxx, c, _Saturation);
                c = sqrt(max(c, 0)); // contrast as the eye sees it (in linear light it cut the dark seats to black)
                c = saturate((c - 0.5) * _Contrast + 0.5); c *= c;
                float2 d = i.uv - 0.5;
                c *= 1 - dot(d, d) * _Vignette;
                return half4(c, 1);
            }
            ENDCG
        }
    }
}
