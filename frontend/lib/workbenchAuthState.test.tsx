import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LoginModalPage } from '../components/auth/LoginModalPage.tsx';
import { InteractiveWorkbench } from '../components/preview/InteractiveWorkbench.tsx';
import {
  INITIAL_CHECKINS,
  INITIAL_INTENTIONS,
  INITIAL_MEMORIES,
} from '../data/mindoraBlueprint.ts';
import type { WorkbenchTab } from '../types/mindora.ts';

function renderWorkbench(tab: WorkbenchTab, isAuthenticated: boolean, empty = false) {
  return renderToStaticMarkup(
    <InteractiveWorkbench
      activeTab={tab}
      onTabChange={() => {}}
      memories={empty ? [] : INITIAL_MEMORIES}
      setMemories={() => {}}
      intentions={empty ? [] : INITIAL_INTENTIONS}
      setIntentions={() => {}}
      checkIns={empty ? [] : INITIAL_CHECKINS}
      setCheckIns={() => {}}
      isAuthenticated={isAuthenticated}
      authSessionKey={isAuthenticated ? 'user-1' : 'guest'}
    />
  );
}

test('InteractiveWorkbench gates saving thoughts before sign-in', () => {
  const html = renderWorkbench('capture', false, false);
  assert.match(html, /Preview Mode/i);
  assert.match(html, /Sign in to Save Thought/i);
  assert.match(html, /Sign in first before saving your thoughts/i);
});

test('InteractiveWorkbench renders empty thought fill-up and vault states cleanly after sign-in', () => {
  const captureHtml = renderWorkbench('capture', true, true);
  assert.match(captureHtml, /Save &amp; Extract Context/i);
  assert.doesNotMatch(captureHtml, /Preview Mode/i);

  const controlHtml = renderWorkbench('control', true, true);
  assert.match(controlHtml, /Your thought vault is empty/i);

  const intentionsHtml = renderWorkbench('intentions', true, true);
  assert.match(intentionsHtml, /No intentions saved yet/i);
  assert.match(intentionsHtml, /Create an intention above first/i);

  const graphHtml = renderWorkbench('graph', true, true);
  assert.match(graphHtml, /No entities match this filter/i);

  const reviewHtml = renderWorkbench('review', true, true);
  assert.match(reviewHtml, /Recurring Themes This Week/i);
});

test('LoginModalPage renders split Keylight passkey + sign-in UI cleanly', () => {
  const html = renderToStaticMarkup(
    <LoginModalPage
      isOpen={true}
      onClose={() => {}}
      currentUser={null}
      guestWorkspace={{ memories: [], intentions: [], checkIns: [] }}
      litRoomsCount={0}
      stageName="Starter Cottage"
      onAuthSuccess={() => {}}
      onUserUpdated={() => {}}
      onSignedOut={() => {}}
    />
  );
  assert.match(html, /Unlock calmly\. Grow without worry\./);
  assert.match(html, /Unlock using a passkey/i);
  assert.match(html, /Most secure/);
  assert.match(html, /keylight\./);
});
