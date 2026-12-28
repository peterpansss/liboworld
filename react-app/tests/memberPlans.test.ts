import { describe, it, expect } from 'vitest';
import {
  buildExerciseNameLookup,
  formatPlanDose,
  humanize,
  planOrigin,
  PLAN_ORIGIN_LABEL,
  prettifyExerciseKey,
} from '../src/lib/memberPlans';

describe('planOrigin', () => {
  it('maps known sources', () => {
    expect(planOrigin('onboarding')).toBe('onboarding');
    expect(planOrigin('Generator')).toBe('generator');
    expect(PLAN_ORIGIN_LABEL[planOrigin('manual')]).toBe('Built by hand');
  });
  it('treats null, missing column and unknown values as unknown', () => {
    expect(planOrigin(null)).toBe('unknown');
    expect(planOrigin(undefined)).toBe('unknown');
    expect(planOrigin('something_new')).toBe('unknown');
  });
});

describe('buildExerciseNameLookup', () => {
  const lookup = buildExerciseNameLookup([
    { id: 'gym_162', slug: 'zercher_squat', name: 'Zercher Squat' },
    { id: 'home_1', slug: '', name: 'Push Up' },
  ]);
  it('resolves by slug first (plan items carry the bundled slug-as-id)', () => {
    expect(lookup('zercher_squat')).toBe('Zercher Squat');
  });
  it('falls back to id, then a prettified key', () => {
    expect(lookup('home_1')).toBe('Push Up');
    expect(lookup('cable_row_left')).toBe('Cable row left');
  });
});

describe('formatters', () => {
  it('formats doses for reps and timed holds', () => {
    expect(formatPlanDose({ sets: 3, reps: 10, reps_unit: 'reps', rest_seconds: 90 })).toBe('3 x 10 · 90s rest');
    expect(formatPlanDose({ sets: 2, reps: 30, reps_unit: 'sec', rest_seconds: null })).toBe('2 x 30s');
    expect(formatPlanDose({ sets: null, reps: null, reps_unit: null, rest_seconds: 0 })).toBe('? x ?');
  });
  it('humanizes enum values', () => {
    expect(humanize('push_pull_legs')).toBe('Push pull legs');
    expect(humanize(null)).toBeNull();
    expect(prettifyExerciseKey('')).toBe('');
  });
});
