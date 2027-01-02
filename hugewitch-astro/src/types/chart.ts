// Kerykeion-native chart types. The sidecar returns this shape; the frontend
// uses canonical Kerykeion point and aspect names throughout.

export interface KerykeionPoint {
  abs_pos: number;
  retrograde: boolean | null;
  speed: number | null;
  house: string | null;
  sign: string;
  position: number;
  motion_state: string | null;
  declination: number | null;
}

export interface KerykeionAspect {
  p1_name: string;
  p2_name: string;
  aspect: string;
  orbit: number;
  aspect_movement: string;
  aspect_degrees: number;
  diff: number;
}

export interface KerykeionLunarPhase {
  moon_phase_name: string;
  degrees_between_s_m: number;
}

export interface KerykeionSubject {
  name: string;
  iso_formatted_utc_datetime: string;
  iso_formatted_local_datetime: string;
  tz_str: string;
  lat: number;
  lng: number;
  houses_system_identifier: string;
  is_diurnal: boolean;
  lunar_phase: KerykeionLunarPhase | null;
  points: Record<string, KerykeionPoint>;
  houses: number[];
}

export interface AspectPattern {
  type: string;
  points: string[];
  apex: string | null;
  house: string | null;
}

export interface KerykeionChart {
  subject: KerykeionSubject;
  aspects: KerykeionAspect[];
  patterns?: AspectPattern[];
}
