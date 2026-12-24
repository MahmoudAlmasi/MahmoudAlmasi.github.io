// What a 10-band equalizer built on Android's DynamicsProcessing really does.
// https://mahmoudalmasi.github.io/tools/dynamicsprocessing-equalizer/
//
// Runs the effect's own code from Android (DPBase and DPFrequency, unchanged) on a PC and measures it with sine tones.
// (c) 2026 Mahmoud Almasi. You may use and change this program freely. Android's code is not included; it is under the Apache License 2.0.
//
// To build it on Linux with g++:
//   git clone --depth 1 --filter=blob:none --sparse https://github.com/LineageOS/android_frameworks_av av
//   git -C av sparse-checkout set media/libeffects/dynamicsproc
//   git clone --depth 1 https://github.com/eigenteam/eigen-git-mirror eigen
//   mkdir -p stub/log stub/android && touch stub/android/log.h
//   printf '#pragma once\n#include <cstddef>\n#include <cstdint>\n#define ALOGV(...)\n#define ALOGW(...)\n#define ALOGE(...)\n' > stub/log/log.h
//   D=av/media/libeffects/dynamicsproc/dsp
//   g++ -O2 -std=c++17 -w -include math.h -Istub -Ieigen -I$D measure.cpp $D/DPFrequency.cpp $D/DPBase.cpp -o measure
//
//   ./measure bands                          one slider at +6 dB: the level at 32 to 500 Hz
//   ./measure sweep 48000 40 0 6 0 0 0 0 0 0 0 0   the whole curve for ten gains: frequency, level in dB
//   ./measure delay                          how much later the sound comes out
#include <log/log.h>
#include <sys/param.h>
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
#include "DPFrequency.h"

using dp_fx::DPFrequency;

static const float CENTERS[10] = {32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000};

// A band is set by its upper edge: halfway to the next center by ear.
static std::vector<float> edges() {
    std::vector<float> e;
    for (int i = 0; i < 10; i++) e.push_back(i < 9 ? sqrtf(CENTERS[i] * CENTERS[i + 1]) : 20000);
    return e;
}

// Samples per frame, worked out the way DP_configureVariant() in EffectDynamicsProcessing.cpp does it.
static size_t blockSize(float frameMs, int rate) {
    int32_t desired = frameMs * rate / 1000.0f;
    if (desired < (int32_t) DPFrequency::getMinBockSize()) return DPFrequency::getMinBockSize();
    return powerof2(desired) ? desired : 1 << (32 - __builtin_clz(desired));
}

struct Effect {
    DPFrequency dp;
    Effect(int rate, float frameMs, const std::vector<float>& edge, const std::vector<float>& gain) {
        const int bands = edge.size();
        dp.init(2, true, bands, false, 0, false, 0, false);   // two channels, only the first equalizer
        const size_t n = blockSize(frameMs, rate);
        dp.configure(n, n / 2, rate);
        for (int ch = 0; ch < 2; ch++) {
            dp_fx::DPEq* eq = dp.getChannel(ch)->getPreEq();
            eq->setEnabled(true);
            for (int b = 0; b < bands; b++) {
                dp_fx::DPEqBand band;
                band.init(true, edge[b], gain[b]);
                eq->setBand(b, band);
            }
        }
    }
    std::vector<float> run(const std::vector<float>& in, size_t frames) {
        std::vector<float> out(in.size(), 0);
        for (size_t k = 0; k + frames * 2 <= in.size(); k += frames * 2) dp.processSamples(&in[k], &out[k], frames * 2);
        return out;
    }
};

// Level change of a steady sine tone, in dB.
static double gainAt(int rate, float frameMs, const std::vector<float>& gain, double hz) {
    Effect fx(rate, frameMs, edges(), gain);
    const size_t count = rate * 4;
    const double level = 0.1;
    std::vector<float> in(count * 2);
    for (size_t i = 0; i < count; i++) in[2 * i] = in[2 * i + 1] = level * sin(2 * M_PI * hz * i / rate);
    const std::vector<float> out = fx.run(in, 480);
    const size_t from = rate, to = from + (size_t) (floor((count - rate / 2 - from) * hz / rate) * rate / hz);
    double re = 0, im = 0;
    for (size_t i = from; i < to; i++) {
        const double w = 2 * M_PI * hz * i / rate;
        re += out[2 * i] * sin(w);
        im += out[2 * i] * cos(w);
    }
    return 20 * log10(2 * sqrt(re * re + im * im) / (to - from) / level);
}

// The longest time a click takes to come out, in ms.
static double delayMs(int rate, float frameMs, size_t frames) {
    double longest = 0;
    for (size_t offset = 0; offset < frames; offset += frames / 8 + 1) {
        Effect fx(rate, frameMs, {20000}, {0});
        std::vector<float> in(rate * 4, 0);
        const size_t at = rate / 2 / frames * frames + offset;
        in[2 * at] = in[2 * at + 1] = 0.5;
        const std::vector<float> out = fx.run(in, frames);
        size_t peak = 0;
        for (size_t i = 0; i < out.size() / 2; i++) if (fabs(out[2 * i]) > fabs(out[2 * peak])) peak = i;
        longest = std::max(longest, (double) peak - (double) at);
    }
    return 1000 * longest / rate;
}

int main(int argc, char** argv) {
    const std::string what = argc > 1 ? argv[1] : "bands";
    if (what == "sweep" && argc == 14) {
        std::vector<float> gain;
        for (int i = 4; i < 14; i++) gain.push_back(atof(argv[i]));
        for (double hz = 20; hz < 20001; hz *= pow(2, 1 / 12.)) printf("%.2f %.3f\n", hz, gainAt(atoi(argv[2]), atof(argv[3]), gain, hz));
        return 0;
    }
    for (int rate : {44100, 48000}) for (float ms : {10.f, 20.f, 40.f, 80.f}) {
        const size_t n = blockSize(ms, rate);
        printf("fs %d  frame %.0f ms -> %zu samples, bins %.2f Hz\n", rate, ms, n, (double) rate / n);
        if (what == "delay") {
            printf("  at most %.1f ms later\n", delayMs(rate, ms, 480));
            continue;
        }
        printf("  slider +6 dB:");
        for (float c : CENTERS) printf("%8.0f", c);
        puts("");
        for (int at = 0; at < 5; at++) {
            printf("  heard at %4.0f:", CENTERS[at]);
            for (int b = 0; b < 10; b++) {
                std::vector<float> gain(10, 0);
                gain[b] = 6;
                printf("%8.3f", gainAt(rate, ms, gain, CENTERS[at]));
            }
            puts("");
        }
    }
}
