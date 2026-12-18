import type { Resident, Vehicle } from './contract'

/**
 * 저장소에 실제로 제공된 이미지 경로만 둔다(public/images).
 * 아직 없는 그림(1·6차시 배경, 건물 단독 그림, 구급차)은 각 화면의 대체 표현을 쓴다.
 */
export const ASSETS = {
  village: '/images/village/town-base.png',
  helper: {
    idle: '/images/rescue/helper.png',
    clue: '/images/rescue/helper-clue.png',
    think: '/images/rescue/helper-think.png',
    compare: '/images/rescue/helper-compare.png',
    retry: '/images/rescue/helper-retry.png',
    end: '/images/rescue/helper-end.png',
  },
  resident: {
    parent: '/images/residents/resident-student.png',
    merchant: '/images/residents/resident-driver.png',
    elder: '/images/residents/resident-rider.png',
    river: '/images/residents/resident-forest.png',
  } satisfies Record<Resident, string>,
  /** 구급차 그림이 없어 승용차 그림에 구급 표시를 덧씌운다. */
  vehicle: {
    bus: '/images/vehicles/bus.png',
    ambulance: '/images/vehicles/car.png',
    truck: '/images/vehicles/truck.png',
  } satisfies Record<Vehicle, string>,
  drive: {
    draw: '/images/drive/draw.png',
    connect: '/images/drive/connect.png',
    create: '/images/drive/create.png',
    drive: '/images/drive/drive.png',
  },
} as const

export type HelperMood = keyof typeof ASSETS.helper
