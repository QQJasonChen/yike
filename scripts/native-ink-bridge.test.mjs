import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
const app = f => readFileSync(new URL('../ios/App/App/' + f, import.meta.url), 'utf8')

test('R2-B4 startup bridge registers Ink and dismisses a save only through finish', () => {
  assert.match(app('Base.lproj/Main.storyboard'), /customClass="YikeBridgeViewController"/)
  assert.match(app('AppDelegate.swift'), /registerPluginInstance\(InkPlugin\(\)\)/)
  const swift = app('InkPlugin.swift')
  assert.match(swift, /CAPPluginMethod\(name: "finish"/)
  assert.match(swift, /func finish\([^]*?vc\.dismiss\(animated: true\)/)
  assert.doesNotMatch(swift.slice(swift.indexOf('@objc private func doneTap')), /dismiss\(/)
})
