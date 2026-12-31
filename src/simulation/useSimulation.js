// Thin React hook over simulationController (all logic lives there).
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { kernelClient } from './kernelClient.js'
import { createSimulationController } from './simulationController.js'

/**
 * @param {{ balls: object, strike: number, spin: {x:number,y:number} }} inputs
 *   current diagram balls (norm coordinates), Contact_Offset and Spin_Offset
 */
export function useSimulation({ balls, strike, spin, onContactFromLine }) {
  const contactCb = useRef(onContactFromLine)
  contactCb.current = onContactFromLine
  const controller = useMemo(
    () => createSimulationController({
      client: kernelClient,
      onContactFromLine: (contact) => contactCb.current?.(contact),
    }),
    [],
  )

  useEffect(() => {
    if (balls) controller.setInputs({ balls, strike, spin })
  }, [controller, balls, strike, spin])

  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)

  return {
    ...state,
    playbackStore: controller.store,
    setCueBall: controller.setCueBall,
    setSpeed: controller.setSpeed,
    setStroke: controller.setStroke,
    setAim: controller.setAim,
    setUseLine: controller.setUseLine,
    setCompensateSquirt: controller.setCompensateSquirt,
    setSelectedLine: controller.setSelectedLine,
    setLines: controller.setLines,
    setSelectedBall: controller.setSelectedBall,
    simulate: controller.simulate,
    retry: controller.retry,
    clear: controller.clear,
    convert: controller.convert,
    toSection: controller.toSection,
    restore: controller.restore,
  }
}
