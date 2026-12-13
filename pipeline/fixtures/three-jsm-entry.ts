import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

(window as unknown as { __fixture: unknown }).__fixture = { THREE, EffectComposer, UnrealBloomPass };
