import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Notifications from 'expo-notifications'
import { addPushTokenListener, getDevicePushToken } from './push-registration/push-token'

vi.mock('expo-notifications', () => ({
  getDevicePushTokenAsync: vi.fn(),
  addPushTokenListener: vi.fn()
}))

const constantsMock = vi.hoisted(() => {
  const constants: { expoConfig: unknown } = { expoConfig: undefined }
  return constants
})
vi.mock('expo-constants', () => ({ default: constantsMock }))

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.unstubAllGlobals()
  constantsMock.expoConfig = undefined
})

describe('getDevicePushToken', () => {
  it.each([
    ['production', false, 'production'],
    ['development', false, 'sandbox'],
    ['production', true, 'production'],
    ['development', true, 'sandbox']
  ])(
    'follows the build-time aps-environment %s over __DEV__=%s: %s',
    async (apsEnvironment, isDev, environment) => {
      vi.stubGlobal('__DEV__', isDev)
      constantsMock.expoConfig = { extra: { apsEnvironment } }
      vi.mocked(Notifications.getDevicePushTokenAsync).mockResolvedValue({
        type: 'ios',
        data: 'a'.repeat(64)
      })

      await expect(getDevicePushToken()).resolves.toMatchObject({ apnsEnvironment: environment })
    }
  )

  describe.each([
    [true, 'sandbox'],
    [false, 'production']
  ] as const)('fallback with __DEV__=%s', (isDev, environment) => {
    beforeEach(() => {
      vi.stubGlobal('__DEV__', isDev)
      vi.mocked(Notifications.getDevicePushTokenAsync).mockResolvedValue({
        type: 'ios',
        data: 'a'.repeat(64)
      })
    })

    it.each(['staging', '', 1, null])(
      'ignores unrecognised apsEnvironment %j and uses the runtime fallback',
      async (apsEnvironment) => {
        constantsMock.expoConfig = { extra: { apsEnvironment } }

        await expect(getDevicePushToken()).resolves.toEqual({
          platform: 'ios',
          token: 'a'.repeat(64),
          apnsEnvironment: environment
        })
      }
    )

    it('uses the runtime fallback when extra has no apsEnvironment', async () => {
      constantsMock.expoConfig = { extra: { eas: { projectId: 'p' } } }

      await expect(getDevicePushToken()).resolves.toMatchObject({ apnsEnvironment: environment })
    })
  })
})

describe('addPushTokenListener', () => {
  it.each([true, false])(
    'reports the build-time sandbox environment for a rolled iOS token with __DEV__=%s',
    (isDev) => {
      vi.stubGlobal('__DEV__', isDev)
      constantsMock.expoConfig = { extra: { apsEnvironment: 'development' } }
      const remove = vi.fn()
      let emit: Notifications.PushTokenListener = () => {
        throw new Error('token listener was not registered')
      }
      vi.mocked(Notifications.addPushTokenListener).mockImplementation((listener) => {
        emit = listener
        return { remove }
      })
      const seen: unknown[] = []

      const stop = addPushTokenListener((token) => seen.push(token))
      emit({ type: 'ios', data: 'b'.repeat(64) })
      stop()

      expect(seen).toEqual([{ platform: 'ios', token: 'b'.repeat(64), apnsEnvironment: 'sandbox' }])
      expect(remove).toHaveBeenCalledTimes(1)
    }
  )
})
