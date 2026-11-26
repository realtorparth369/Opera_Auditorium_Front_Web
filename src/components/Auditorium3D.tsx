import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";

import {
  getSeatCameraPosition,
  getSeatCameraTarget,
  getTierCameraHeight,
} from "../data/seats";
import type { SeatInfo, SectionName, SeatLevel } from "../data/seats";

type Props = {
  seats: SeatInfo[];
  section: SectionName;
  level?: SeatLevel;
  selectedSeatId: string | null;
  selectedSeatIds?: string[];
  previewSeatId: string | null;
  onSelectSeat: (seat: SeatInfo) => void;
  onToggleSeat?: (seat: SeatInfo) => void;
  onRemoveSeat?: (seatId: string) => void;
  onClearSelection?: () => void;
  onChangeLevel?: (level: SeatLevel) => void;
  onChangePerformance?: () => void;
  onAddToCart?: (seat: SeatInfo) => void;
  onAddMultipleToCart?: (seats: SeatInfo[]) => void;
};

type Motion = {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  yaw: number;
  pitch: number;
  targetYaw: number;
  targetPitch: number;
  targetPosition: THREE.Vector3;
  intro: boolean;
  introTime: number;
  transition: boolean;
  transitionTime: number;
  transitionDuration: number;
  fromPosition: THREE.Vector3;
  toPosition: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  velocity: THREE.Vector3;
  input: THREE.Vector2;
  angular: THREE.Vector2;
  smoothedDt: number;
};

const STAGE_POSITION = new THREE.Vector3(0, 3.1, -15.0);
const INTRO_START = new THREE.Vector3(0, 5.0, -8.15);
const INTRO_SPIN_POSITION = new THREE.Vector3(0, 5.25, -7.45);
const OVERVIEW_POSITION = new THREE.Vector3(0, 2.0, -2.8);
const OVERVIEW_TARGET = new THREE.Vector3(0, 2.0, 12.0);

const BALCONY_SLOPE_MULTIPLIER = 1.32;
const FIRST_BALCONY_LIFT = 10.0;
const SECOND_BALCONY_LIFT = 20.0;
const FIRST_BALCONY_REAR_SHIFT = 5.0;
const SECOND_BALCONY_REAR_SHIFT = 10.0;

const WALK_SPEED = 6.4;
const CAMERA_POSITION_DAMPING = 24;
const CAMERA_ROTATION_DAMPING = 28;
const CAMERA_ACCELERATION = 22;
const INTRO_DURATION = 10.0;
const SEAT_TRANSITION_DURATION = 0.95;

const GOLD = "#d5ad6b";
const BACKGROUND_MUSIC_PATH = "/back.mp3";
const OPERA_BARITONE_PATH = "/models/opera-baritone-bb3b5d.glb";
const OPERA_SOPRANO_PATH = "/models/opera-soprano-e0f678.glb";


function smoothCurve(t: number) {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function forwardFromAngles(yaw: number, pitch: number) {
  return new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch)
  ).normalize();
}

function anglesFromTarget(
  position: THREE.Vector3,
  target: THREE.Vector3
) {
  const direction = target.clone().sub(position).normalize();

  return {
    yaw: Math.atan2(direction.x, -direction.z),
    pitch: Math.atan2(
      direction.y,
      Math.hypot(direction.x, direction.z)
    ),
  };
}

function getLevelOverview(
  level: SeatLevel,
  seats: SeatInfo[] = [],
  mainFloorArea: "front" | "back" = "front"
): {
  position: THREE.Vector3;
  target: THREE.Vector3;
} {
  const stageTarget = new THREE.Vector3(0, 3.1, -15.0);

  if (level === "Main Floor") {
    const mainFloorSeats = seats.filter((seat) => seat.level === "Main Floor");
    const orderedSeats = [...mainFloorSeats].sort((a, b) => a.position[2] - b.position[2]);
    const midpoint = orderedSeats[Math.floor(orderedSeats.length / 2)]?.position[2] ?? -2.5;
    const selectedSeats = mainFloorSeats.filter((seat) =>
      mainFloorArea === "front"
        ? seat.position[2] <= midpoint
        : seat.position[2] > midpoint
    );
    const sectionCenterZ = selectedSeats.length
      ? selectedSeats.reduce((sum, seat) => sum + seat.position[2], 0) / selectedSeats.length
      : mainFloorArea === "back" ? 1.5 : -4.5;

    return {
      position: new THREE.Vector3(0, 2.65, -11.35),
      target: new THREE.Vector3(0, 1.75, sectionCenterZ),
    };
  }

  const cameraY = level === "First Balcony" ? 12.8 : 22.8;

  return {
    position: new THREE.Vector3(0, cameraY, -7.65),
    target: stageTarget,
  };
}

function getCameraBounds(seats: SeatInfo[], level?: SeatLevel) {
  const tierSeats = level ? seats.filter((seat) => seat.level === level) : seats;

  if (!tierSeats.length) {
    return { minX: -20.5, maxX: 20.5, minZ: -10.65, maxZ: 18.0 };
  }

  const minX = Math.min(...tierSeats.map((seat) => seat.position[0]));
  const maxX = Math.max(...tierSeats.map((seat) => seat.position[0]));
  const rearMostZ = Math.max(...tierSeats.map((seat) => seat.position[2]));

  return {
    minX: Math.max(-22.0, minX - 2.6),
    maxX: Math.min(22.0, maxX + 2.6),
    minZ: -10.65,
    maxZ: Math.max(-2.3, rearMostZ - 1.4),
  };
}

function makeMotion(): Motion {
  const angles = anglesFromTarget(INTRO_START, STAGE_POSITION);

  return {
    position: INTRO_START.clone(),
    lookAt: STAGE_POSITION.clone(),
    yaw: angles.yaw,
    pitch: angles.pitch,
    targetYaw: angles.yaw,
    targetPitch: angles.pitch,
    targetPosition: INTRO_START.clone(),
    intro: true,
    introTime: 0,
    transition: false,
    transitionTime: 0,
    transitionDuration: SEAT_TRANSITION_DURATION,
    fromPosition: INTRO_START.clone(),
    toPosition: OVERVIEW_POSITION.clone(),
    fromTarget: STAGE_POSITION.clone(),
    toTarget: OVERVIEW_TARGET.clone(),
    velocity: new THREE.Vector3(),
    input: new THREE.Vector2(),
    angular: new THREE.Vector2(),
    smoothedDt: 0.016,
  };
}

function CameraRig({
  motion,
  seats,
  activeLevel,
  mainFloorArea,
  previewSeat,
  onIntroComplete,
}: {
  motion: React.MutableRefObject<Motion>;
  seats: SeatInfo[];
  activeLevel: SeatLevel;
  mainFloorArea: "front" | "back";
  previewSeat: SeatInfo | null;
  onIntroComplete: () => void;
}) {
  const { camera } = useThree();
  const bounds = useMemo(() => getCameraBounds(seats, activeLevel), [seats, activeLevel]);

  const forward = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const desired = useMemo(() => new THREE.Vector3(), []);
  const direction = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const state = motion.current;
    const rawDt = Math.min(delta, 0.05);
    state.smoothedDt = THREE.MathUtils.lerp(state.smoothedDt, rawDt, 0.2);
    const dt = state.smoothedDt;

    if (state.intro) {
      state.introTime += dt;

      const rawProgress = THREE.MathUtils.clamp(
        state.introTime / INTRO_DURATION,
        0,
        1
      );

      const approachEnd = 0.16;
      const spinEnd = 0.70;
      const initialAngles = anglesFromTarget(INTRO_SPIN_POSITION, STAGE_POSITION);
      const finalAngles = anglesFromTarget(OVERVIEW_POSITION, OVERVIEW_TARGET);
      const spinEndYaw = initialAngles.yaw + Math.PI * 2;
      let finalYaw = finalAngles.yaw;
      while (finalYaw < spinEndYaw - Math.PI) finalYaw += Math.PI * 2;
      while (finalYaw > spinEndYaw + Math.PI) finalYaw -= Math.PI * 2;

      if (rawProgress < approachEnd) {
        const phase = smoothCurve(rawProgress / approachEnd);
        state.position.lerpVectors(INTRO_START, INTRO_SPIN_POSITION, phase);
        state.lookAt.copy(STAGE_POSITION);
        state.targetPosition.copy(state.position);
        const angles = anglesFromTarget(state.position, state.lookAt);
        state.yaw = angles.yaw;
        state.pitch = angles.pitch;
      } else if (rawProgress < spinEnd) {
        const phase = (rawProgress - approachEnd) / (spinEnd - approachEnd);
        const yaw = initialAngles.yaw + Math.PI * 2 * phase;
        state.position.copy(INTRO_SPIN_POSITION);
        state.yaw = yaw;
        state.pitch = initialAngles.pitch;
        state.lookAt.copy(state.position).addScaledVector(
          forwardFromAngles(yaw, initialAngles.pitch),
          22
        );
        state.targetPosition.copy(state.position);
      } else {
        const phase = smoothCurve((rawProgress - spinEnd) / (1 - spinEnd));
        state.position.lerpVectors(INTRO_SPIN_POSITION, OVERVIEW_POSITION, phase);
        state.yaw = THREE.MathUtils.lerp(spinEndYaw, finalYaw, phase);
        state.pitch = THREE.MathUtils.lerp(initialAngles.pitch, finalAngles.pitch, phase);
        state.lookAt.copy(state.position).addScaledVector(
          forwardFromAngles(state.yaw, state.pitch),
          22
        );
        state.targetPosition.copy(state.position);
      }

      state.targetYaw = state.yaw;
      state.targetPitch = state.pitch;

      if (rawProgress >= 1) {
        state.intro = false;

        state.position.copy(OVERVIEW_POSITION);
        state.lookAt.copy(OVERVIEW_TARGET);
        state.targetPosition.copy(OVERVIEW_POSITION);

        const finalAngles = anglesFromTarget(
          OVERVIEW_POSITION,
          OVERVIEW_TARGET
        );

        state.yaw = finalAngles.yaw;
        state.pitch = finalAngles.pitch;
        state.targetYaw = finalAngles.yaw;
        state.targetPitch = finalAngles.pitch;

        state.velocity.set(0, 0, 0);
        state.input.set(0, 0);
        state.angular.set(0, 0);

        window.requestAnimationFrame(() => {
          onIntroComplete();
        });
      }
    } else if (state.transition) {
      state.transitionTime += dt;

      const rawProgress = THREE.MathUtils.clamp(
        state.transitionTime / state.transitionDuration,
        0,
        1
      );

      const progress = smoothCurve(rawProgress);

      state.position.lerpVectors(
        state.fromPosition,
        state.toPosition,
        progress
      );

      state.lookAt.lerpVectors(
        state.fromTarget,
        state.toTarget,
        progress
      );

      state.targetPosition.copy(state.position);

      const angles = anglesFromTarget(state.position, state.lookAt);
      state.yaw = angles.yaw;
      state.pitch = angles.pitch;
      state.targetYaw = angles.yaw;
      state.targetPitch = angles.pitch;

      if (rawProgress >= 1) {
        state.transition = false;

        state.position.copy(state.toPosition);
        state.lookAt.copy(state.toTarget);
        state.targetPosition.copy(state.toPosition);

        state.velocity.set(0, 0, 0);
        state.input.set(0, 0);
        state.angular.set(0, 0);
      }
    } else if (previewSeat) {
      state.velocity.set(0, 0, 0);
      state.input.set(0, 0);
      state.angular.set(0, 0);
      state.yaw = THREE.MathUtils.damp(
        state.yaw,
        state.targetYaw,
        CAMERA_ROTATION_DAMPING,
        dt
      );
      state.pitch = THREE.MathUtils.damp(
        state.pitch,
        state.targetPitch,
        CAMERA_ROTATION_DAMPING,
        dt
      );
      direction.copy(forwardFromAngles(state.yaw, state.pitch));
      state.lookAt.copy(state.position).addScaledVector(direction, 22);
    } else {
      state.yaw = THREE.MathUtils.damp(
        state.yaw,
        state.targetYaw,
        CAMERA_ROTATION_DAMPING,
        dt
      );

      state.pitch = THREE.MathUtils.damp(
        state.pitch,
        state.targetPitch,
        CAMERA_ROTATION_DAMPING,
        dt
      );

      forward.set(Math.sin(state.yaw), 0, -Math.cos(state.yaw));
      right.set(Math.cos(state.yaw), 0, Math.sin(state.yaw));

      desired
        .copy(forward)
        .multiplyScalar(state.input.y)
        .addScaledVector(right, state.input.x);

      if (desired.lengthSq() > 1) {
        desired.normalize();
      }

      desired.multiplyScalar(WALK_SPEED);

      state.velocity.x = THREE.MathUtils.damp(
        state.velocity.x,
        desired.x,
        CAMERA_ACCELERATION,
        dt
      );

      state.velocity.z = THREE.MathUtils.damp(
        state.velocity.z,
        desired.z,
        CAMERA_ACCELERATION,
        dt
      );

      state.targetPosition.x = THREE.MathUtils.clamp(
        state.targetPosition.x + state.velocity.x * dt,
        bounds.minX,
        bounds.maxX
      );

      state.targetPosition.z = THREE.MathUtils.clamp(
        state.targetPosition.z + state.velocity.z * dt,
        bounds.minZ,
        bounds.maxZ
      );

      const levelOverview = getLevelOverview(activeLevel, seats, mainFloorArea).position;
      const isAtOverview =
        state.targetPosition.distanceToSquared(levelOverview) < 0.01 &&
        state.velocity.lengthSq() < 0.001;

      if (!isAtOverview) {
        state.targetPosition.y = getTierCameraHeight(
          seats,
          activeLevel,
          state.targetPosition.z,
          1.72,
          state.targetPosition.x
        );
      }

      state.position.x = THREE.MathUtils.damp(
        state.position.x,
        state.targetPosition.x,
        CAMERA_POSITION_DAMPING,
        dt
      );

      state.position.y = THREE.MathUtils.damp(
        state.position.y,
        state.targetPosition.y,
        CAMERA_POSITION_DAMPING,
        dt
      );

      state.position.z = THREE.MathUtils.damp(
        state.position.z,
        state.targetPosition.z,
        CAMERA_POSITION_DAMPING,
        dt
      );

      direction.copy(forwardFromAngles(state.yaw, state.pitch));
      state.lookAt.copy(state.position).addScaledVector(direction, 20);
    }

    if (!state.intro) {
      state.position.x = THREE.MathUtils.clamp(state.position.x, bounds.minX, bounds.maxX);
      state.position.z = THREE.MathUtils.clamp(state.position.z, bounds.minZ, bounds.maxZ);
      state.targetPosition.x = THREE.MathUtils.clamp(state.targetPosition.x, bounds.minX, bounds.maxX);
      state.targetPosition.z = THREE.MathUtils.clamp(state.targetPosition.z, bounds.minZ, bounds.maxZ);
      state.position.y = THREE.MathUtils.clamp(state.position.y, 1.35, 34.0);
      state.targetPosition.y = THREE.MathUtils.clamp(state.targetPosition.y, 1.35, 34.0);
    }

    camera.position.copy(state.position);
    camera.lookAt(state.lookAt);
  });

  return null;
}

function SeatInstances({
  seats,
  activeLevel,
  mainFloorArea,
  selectedSeatIdsSet,
  onToggleSeat,
  dragRef,
}: {
  seats: SeatInfo[];
  activeLevel: SeatLevel;
  mainFloorArea: "front" | "back";
  selectedSeatIdsSet: Set<string>;
  onToggleSeat: (seat: SeatInfo) => void;
  dragRef: React.MutableRefObject<{ moved: boolean }>;
}) {
  const cushionRef = useRef<THREE.InstancedMesh>(null);
  const backRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);
  const legRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  const cushionGeo = useMemo(
    () => new RoundedBoxGeometry(0.46, 0.16, 0.44, 2, 0.045),
    []
  );

  const backGeo = useMemo(
    () => new RoundedBoxGeometry(0.46, 0.68, 0.15, 2, 0.045),
    []
  );

  const armGeo = useMemo(
    () => new RoundedBoxGeometry(0.065, 0.085, 0.39, 1, 0.02),
    []
  );

  const legGeo = useMemo(
    () => new THREE.CylinderGeometry(0.028, 0.036, 0.40, 6),
    []
  );

  const fabric = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        roughness: 0.86,
      }),
    []
  );

  const metal = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#292a30",
        metalness: 0.72,
        roughness: 0.32,
      }),
    []
  );

  useEffect(() => {
    const cushion = cushionRef.current;
    const back = backRef.current;
    const arms = armRef.current;
    const legs = legRef.current;

    if (!cushion || !back || !arms || !legs) return;

    const setInstance = (
      mesh: THREE.InstancedMesh,
      index: number,
      x: number,
      y: number,
      z: number,
      rotationX = 0,
      rotationY = 0
    ) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rotationX, rotationY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    };

    const localOffset = (seat: SeatInfo, ox: number, oy: number, oz: number) => {
      const offset = new THREE.Vector3(ox, oy, oz);
      return [seat.position[0] + offset.x, seat.position[1] + offset.y, seat.position[2] + offset.z] as const;
    };

    const colorUnavailable = new THREE.Color("#34343b");
    const colorSelected = new THREE.Color("#FFD700");
    const colorActive = new THREE.Color("#8b4857");
    const backColor = new THREE.Color();
    const orderedMainFloor = seats
      .filter((item) => item.level === "Main Floor")
      .sort((a, b) => a.position[2] - b.position[2]);
    const midpoint = orderedMainFloor[Math.floor(orderedMainFloor.length / 2)]?.position[2] ?? 0;
    seats.forEach((seat, index) => {
      const [x, y, z] = seat.position;

      const inActiveMainFloorArea = seat.level !== "Main Floor" ||
        (mainFloorArea === "front" ? seat.position[2] <= midpoint : seat.position[2] > midpoint);
      const isActiveSeat = seat.level === activeLevel && inActiveMainFloorArea;
      const unavailable = seat.status !== "available";
      const selected = selectedSeatIdsSet.has(seat.id);
      const color = !isActiveSeat || unavailable
        ? colorUnavailable
        : selected
          ? colorSelected
          : colorActive;

      const legOffsets = [
        [-0.145, 0.20, -0.12],
        [0.145, 0.20, -0.12],
        [-0.145, 0.20, 0.13],
        [0.145, 0.20, 0.13],
      ] as const;
      legOffsets.forEach(([ox, oy, oz], legIndex) => {
        const point = localOffset(seat, ox, oy, oz);
        setInstance(legs, index * 4 + legIndex, point[0], point[1], point[2], 0, 0);
      });

      setInstance(cushion, index, x, y + 0.45, z, -0.025, 0);
      const backPoint = localOffset(seat, 0, 0.82, 0.17);
      setInstance(back, index, backPoint[0], backPoint[1], backPoint[2], -0.10, 0);

      const leftArm = localOffset(seat, -0.265, 0.56, 0.005);
      const rightArm = localOffset(seat, 0.265, 0.56, 0.005);
      setInstance(arms, index * 2, leftArm[0], leftArm[1], leftArm[2], 0, 0);
      setInstance(arms, index * 2 + 1, rightArm[0], rightArm[1], rightArm[2], 0, 0);

      cushion.setColorAt(index, color);
      backColor.copy(color).multiplyScalar(0.9);
      back.setColorAt(index, backColor);
    });

    [cushion, back, arms, legs].forEach((mesh) => {
      mesh.instanceMatrix.needsUpdate = true;

      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }

      mesh.computeBoundingSphere();
    });
  }, [seats, selectedSeatIdsSet, dummy, activeLevel, mainFloorArea]);

  const clickSeat = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      if (dragRef.current.moved) return;

      event.stopPropagation();

      const index = event.instanceId;
      if (index === undefined) return;

      const seat = seats[index];

      if (!seat || seat.status !== "available") return;
      if (seat.level !== activeLevel) return;
      if (seat.level === "Main Floor") {
        const mainFloorSeats = seats
          .filter((item) => item.level === "Main Floor")
          .sort((a, b) => a.position[2] - b.position[2]);
        const midpoint = mainFloorSeats[Math.floor(mainFloorSeats.length / 2)]?.position[2] ?? 0;
        const isActiveArea = mainFloorArea === "front"
          ? seat.position[2] <= midpoint
          : seat.position[2] > midpoint;
        if (!isActiveArea) return;
      }
      onToggleSeat(seat);
    },
    [seats, onToggleSeat, dragRef, activeLevel, mainFloorArea]
  );

  return (
    <>
      <instancedMesh ref={legRef} args={[legGeo, metal, seats.length * 4]} />

      <instancedMesh
        ref={cushionRef}
        args={[cushionGeo, fabric, seats.length]}
        onClick={clickSeat}
      />

      <instancedMesh
        ref={backRef}
        args={[backGeo, fabric, seats.length]}
        onClick={clickSeat}
      />

      <instancedMesh ref={armRef} args={[armGeo, metal, seats.length * 2]} />
    </>
  );
}


function RowDecks({ seats }: { seats: SeatInfo[] }) {
  const rows = useMemo(() => {
    const grouped = new Map<string, SeatInfo[]>();
    seats.forEach((seat) => {
      const key = `${seat.level}|${seat.section}|${seat.rowLabel}`;
      const row = grouped.get(key) ?? [];
      row.push(seat);
      grouped.set(key, row);
    });

    const clusters: {
      key: string;
      x: number;
      y: number;
      z: number;
      width: number;
      depth: number;
      level: SeatLevel;
      sectionKey: string;
      rowLabel: string;
    }[] = [];

    grouped.forEach((row, key) => {
      const sorted = [...row].sort((a, b) => a.position[0] - b.position[0]);
      let current: SeatInfo[] = [];
      const flush = (clusterIndex: number) => {
        if (!current.length) return;
        const xs = current.map((seat) => seat.position[0]);
        const ys = current.map((seat) => seat.position[1]);
        const zs = current.map((seat) => seat.position[2]);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        clusters.push({
          key: `${key}|segment-${clusterIndex}`,
          x: (minX + maxX) / 2,
          y: ys.reduce((sum, value) => sum + value, 0) / ys.length,
          z: zs.reduce((sum, value) => sum + value, 0) / zs.length,
          width: Math.max(0.72, maxX - minX + 0.58),
          depth: 1.38,
          level: current[0].level,
          sectionKey: `${current[0].level}|${current[0].section}`,
          rowLabel: current[0].rowLabel,
        });
        current = [];
      };

      let segment = 0;
      sorted.forEach((seat, index) => {
        if (index > 0) {
          const gap = seat.position[0] - sorted[index - 1].position[0];
          if (gap > 0.92) {
            flush(segment++);
          }
        }
        current.push(seat);
      });
      flush(segment);
    });

    const byLevel = new Map<SeatLevel, typeof clusters>();
    clusters.forEach((row) => {
      const list = byLevel.get(row.level) ?? [];
      list.push(row);
      byLevel.set(row.level, list);
    });

    const steps = clusters.map((row) => {
      const sameSectionRows = clusters
        .filter((candidate) => candidate.sectionKey === row.sectionKey)
        .sort((a, b) => a.z - b.z);
      const previous = sameSectionRows.filter((candidate) => candidate.z < row.z - 0.25).at(-1);
      const previousY = previous?.y ?? row.y - 0.34;
      const rise = Math.max(0.12, row.y - previousY);
      return { ...row, rise };
    });

    const aisleGroups = new Map<string, typeof steps>();
    steps.forEach((row) => {
      const key = `${row.level}|${row.rowLabel}`;
      const group = aisleGroups.get(key) ?? [];
      group.push(row);
      aisleGroups.set(key, group);
    });

    const aisleSteps: {
      key: string;
      x: number;
      y: number;
      z: number;
      width: number;
      depth: number;
      level: SeatLevel;
      rise: number;
    }[] = [];

    aisleGroups.forEach((group) => {
      const ordered = [...group].sort((a, b) => a.x - b.x);
      for (let index = 1; index < ordered.length; index += 1) {
        const left = ordered[index - 1];
        const right = ordered[index];
        const leftEdge = left.x + left.width / 2;
        const rightEdge = right.x - right.width / 2;
        const gap = rightEdge - leftEdge;
        if (gap < 0.9) continue;
        const width = gap + 0.16;
        const rise = Math.max(left.rise, right.rise, 0.14);
        aisleSteps.push({
          key: `${left.key}|aisle|${right.key}`,
          x: (leftEdge + rightEdge) / 2,
          y: (left.y + right.y) / 2,
          z: (left.z + right.z) / 2,
          width,
          depth: Math.max(left.depth, right.depth),
          level: left.level,
          rise,
        });
      }
    });

    const supportBases = new Map<SeatLevel, number>();
    (['Main Floor', 'First Balcony', 'Second Balcony'] as SeatLevel[]).forEach((level) => {
      const levelRows = steps.filter((row) => row.level === level);
      if (!levelRows.length) return;
      const lowestRowY = Math.min(...levelRows.map((row) => row.y));
      supportBases.set(level, level === 'Main Floor' ? -0.25 : lowestRowY - 0.73);
    });

    return { steps, byLevel, supportBases, aisleSteps };
  }, [seats]);

  return (
    <group>
      {rows.steps.map((row) => {
        const supportBaseY = rows.supportBases.get(row.level) ?? -0.25;
        const supportHeight = Math.max(0.12, row.y - supportBaseY - 0.28);
        const deckColor = row.level === "Second Balcony" ? "#40333e" : row.level === "First Balcony" ? "#493744" : "#513b46";
        const supportColor = row.level === "Main Floor" ? "#392a32" : row.level === "First Balcony" ? "#40313d" : "#352a36";

        return (
          <group key={row.key}>
            <mesh position={[row.x, supportBaseY + supportHeight / 2, row.z]}>
              <boxGeometry args={[row.width + 0.18, supportHeight, row.depth + 0.18]} />
              <meshStandardMaterial color={supportColor} roughness={0.9} />
            </mesh>
            <mesh position={[row.x, row.y - 0.14, row.z]}>
              <boxGeometry args={[row.width + 0.22, 0.28, row.depth + 0.2]} />
              <meshStandardMaterial color={deckColor} roughness={0.86} />
            </mesh>
            <mesh position={[row.x, row.y - row.rise / 2 - 0.005, row.z - row.depth / 2 + 0.035]}>
              <boxGeometry args={[row.width + 0.22, row.rise, 0.12]} />
              <meshStandardMaterial color={row.level === "Main Floor" ? "#684b4b" : "#594351"} roughness={0.88} />
            </mesh>
            <mesh position={[row.x, row.y - 0.025, row.z + row.depth / 2 - 0.045]}>
              <boxGeometry args={[row.width + 0.22, 0.025, 0.055]} />
              <meshStandardMaterial color={GOLD} emissive={GOLD} emissiveIntensity={0.42} metalness={0.72} roughness={0.35} />
            </mesh>
          </group>
        );
      })}
      {rows.aisleSteps.map((aisle) => {
        const treadColor = aisle.level === "Main Floor" ? "#684b4b" : "#594351";
        return (
          <group key={aisle.key}>
            <mesh position={[aisle.x, aisle.y - 0.14, aisle.z]}>
              <boxGeometry args={[aisle.width, 0.28, aisle.depth + 0.12]} />
              <meshStandardMaterial color={treadColor} roughness={0.88} />
            </mesh>
            <mesh position={[aisle.x, aisle.y - 0.025, aisle.z - aisle.depth / 2 + 0.07]}>
              <boxGeometry args={[aisle.width - 0.12, 0.035, 0.075]} />
              <meshStandardMaterial color={GOLD} emissive={GOLD} emissiveIntensity={1.15} metalness={0.35} roughness={0.3} />
            </mesh>
            <mesh position={[aisle.x, aisle.y - aisle.rise / 2, aisle.z - aisle.depth / 2 + 0.025]}>
              <boxGeometry args={[aisle.width, aisle.rise, 0.11]} />
              <meshStandardMaterial color={treadColor} roughness={0.9} />
            </mesh>
          </group>
        );
      })}
      {Array.from(rows.byLevel.entries()).map(([level, levelRows]) => {
        const minX = Math.min(...levelRows.map((row) => row.x - row.width / 2));
        const maxX = Math.max(...levelRows.map((row) => row.x + row.width / 2));
        const minZ = Math.min(...levelRows.map((row) => row.z - row.depth / 2));
        const maxZ = Math.max(...levelRows.map((row) => row.z + row.depth / 2));
        const baseY = Math.min(...levelRows.map((row) => row.y)) - 0.52;
        return (
          <mesh key={`${level}-continuous-foundation`} position={[(minX + maxX) / 2, baseY, (minZ + maxZ) / 2]}>
            <boxGeometry args={[maxX - minX + 0.8, 0.42, maxZ - minZ + 0.8]} />
            <meshStandardMaterial color={level === "Main Floor" ? "#392a32" : "#302631"} roughness={0.92} />
          </mesh>
        );
      })}
    </group>
  );
}

function AnimatedOperaCharacter({
  modelPath,
  animationName,
  position,
  targetHeight = 2.45,
  hipHop = false,
}: {
  modelPath: string;
  animationName: string;
  position: [number, number, number];
  targetHeight?: number;
  hipHop?: boolean;
}) {
  const gltf = useLoader(GLTFLoader, modelPath);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const bonesRef = useRef<Record<string, THREE.Bone>>({});
  const baseRotationsRef = useRef<Record<string, THREE.Euler>>({});
  const timeRef = useRef(0);

  const performer = useMemo(() => {
    const model = clone(gltf.scene);

    model.traverse((object) => {
      if (object instanceof THREE.Bone) {
        bonesRef.current[object.name] = object;
      }
    });

    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());

    const scale = targetHeight / Math.max(size.y, 0.001);

    model.scale.setScalar(scale);

    model.position.set(
      -center.x * scale,
      -bounds.min.y * scale,
      -center.z * scale
    );

    return model;
  }, [gltf.scene, targetHeight]);

  useEffect(() => {
    const mixer = new THREE.AnimationMixer(performer);
    mixerRef.current = mixer;

    const clip = gltf.animations.find((item) =>
      item.name.toLowerCase().includes(animationName.toLowerCase())
    );

    if (clip) {
      const action = mixer.clipAction(clip);
      action.reset();
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.play();
    }

    Object.entries(bonesRef.current).forEach(([name, bone]) => {
      baseRotationsRef.current[name] = bone.rotation.clone();
    });

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(performer);
      mixerRef.current = null;
    };
  }, [gltf.animations, performer, animationName]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    mixerRef.current?.update(dt);

    if (!hipHop) return;

    timeRef.current += dt;

    const t = timeRef.current;
    const bones = bonesRef.current;

    const getBone = (name: string) => bones[name];

    const setBoneRotation = (
      name: string,
      x: number,
      y: number,
      z: number
    ) => {
      const bone = getBone(name);
      const base = baseRotationsRef.current[name];

      if (!bone || !base) return;

      bone.rotation.set(base.x + x, base.y + y, base.z + z);
    };

    const bounce = Math.abs(Math.sin(t * 5.5));
    const sway = Math.sin(t * 2.8);
    const fastSway = Math.sin(t * 5.5);
    const armSwing = Math.sin(t * 4.2);

    setBoneRotation("Hips", 0.08 * Math.sin(t * 5.5), 0.12 * sway, 0.16 * fastSway);
    setBoneRotation("Spine", 0.08 + bounce * 0.10, 0.12 * sway, 0.10 * fastSway);
    setBoneRotation("Spine1", 0.05 * Math.sin(t * 5.5), 0.16 * sway, 0.08 * Math.sin(t * 3.5));
    setBoneRotation("Spine2", 0.04 * Math.sin(t * 5), -0.12 * sway, 0.06 * fastSway);
    setBoneRotation("LeftShoulder", 0.25 + 0.18 * armSwing, 0, -0.20);
    setBoneRotation("RightShoulder", -0.20 - 0.18 * armSwing, 0, 0.20);
    setBoneRotation("LeftArm", -0.45 + 0.50 * Math.sin(t * 4.2), 0.12 * sway, -0.45 + 0.25 * Math.cos(t * 4.2));
    setBoneRotation("RightArm", -0.45 - 0.50 * Math.sin(t * 4.2), -0.12 * sway, 0.45 - 0.25 * Math.cos(t * 4.2));
    setBoneRotation("LeftForeArm", -0.75 + 0.35 * Math.sin(t * 5.5), 0, -0.12);
    setBoneRotation("RightForeArm", -0.75 - 0.35 * Math.sin(t * 5.5), 0, 0.12);
    setBoneRotation("LeftHand", 0.10 * Math.sin(t * 7), 0, 0.18 * Math.sin(t * 6));
    setBoneRotation("RightHand", -0.10 * Math.sin(t * 7), 0, -0.18 * Math.sin(t * 6));
    setBoneRotation("LeftUpLeg", 0.28 * Math.sin(t * 4.2), 0, 0.08);
    setBoneRotation("RightUpLeg", -0.28 * Math.sin(t * 4.2), 0, -0.08);
    setBoneRotation("LeftLeg", -0.18 * Math.max(0, Math.sin(t * 4.2)), 0, 0);
    setBoneRotation("RightLeg", -0.18 * Math.max(0, -Math.sin(t * 4.2)), 0, 0);
    setBoneRotation("Neck", 0.05 * Math.sin(t * 5.5), 0.10 * sway, 0.06 * fastSway);
    setBoneRotation("Head", 0.04 * Math.sin(t * 5.5), -0.12 * sway, 0.08 * fastSway);
  });

  return (
    <group position={position}>
      <primitive object={performer} />
    </group>
  );
}

function OperaEnsemble() {
  return (
    <group>
      <AnimatedOperaCharacter
        modelPath={OPERA_BARITONE_PATH}
        animationName="Dance"
        position={[-1.35, 0.65, 0.65]}
        targetHeight={2.45}
      />

      <AnimatedOperaCharacter
        modelPath={OPERA_SOPRANO_PATH}
        animationName="Idle"
        position={[1.35, 0.65, 0.65]}
        targetHeight={2.45}
        hipHop
      />
    </group>
  );
}


function ReferenceStageCurtain({
  width,
  height,
  position,
  color,
  darkColor,
  folds = 48,
}: {
  width: number;
  height: number;
  position: [number, number, number];
  color: string;
  darkColor: string;
  folds?: number;
}) {
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[width, height, 0.12]} />
        <meshStandardMaterial
          color={darkColor}
          roughness={0.96}
        />
      </mesh>

      {Array.from({ length: folds }).map((_, index) => {
        const spacing = width / folds;
        const x = -width / 2 + spacing * index + spacing / 2;

        return (
          <group key={index} position={[x, 0, 0.09]}>
            <mesh>
              <boxGeometry
                args={[
                  spacing * 0.76,
                  height * 0.98,
                  0.16,
                ]}
              />
              <meshStandardMaterial
                color={index % 2 === 0 ? color : darkColor}
                roughness={0.93}
              />
            </mesh>

            <mesh position={[-spacing * 0.23, 0, 0.085]}>
              <boxGeometry
                args={[spacing * 0.16, height * 0.94, 0.035]}
              />
              <meshStandardMaterial
                color={color}
                roughness={0.96}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function ReferenceStageOrangeWing({
  side,
  width,
  height,
}: {
  side: -1 | 1;
  width: number;
  height: number;
}) {
  const centerX = side * (16.6 - width / 2);

  return (
    <group position={[centerX, height / 2, -2.48]}>
      <mesh>
        <boxGeometry args={[width, height, 0.42]} />
        <meshStandardMaterial
          color="#843b1c"
          roughness={0.72}
        />
      </mesh>

      {Array.from({ length: 9 }).map((_, index) => {
        const panelHeight = height / 9;
        const y = -height / 2 + panelHeight * index + panelHeight / 2;

        return (
          <group key={index} position={[0, y, 0.225]}>
            <mesh>
              <boxGeometry
                args={[width * 0.96, panelHeight * 0.84, 0.045]}
              />
              <meshStandardMaterial
                color={index % 2 === 0 ? "#a34d25" : "#873719"}
                roughness={0.68}
              />
            </mesh>

            <mesh position={[0, -panelHeight * 0.39, 0.025]}>
              <boxGeometry args={[width * 0.94, 0.035, 0.025]} />
              <meshStandardMaterial
                color="#c16b32"
                metalness={0.18}
                roughness={0.5}
              />
            </mesh>
          </group>
        );
      })}

      <mesh position={[0, 0, 0.27]}>
        <boxGeometry args={[0.10, height, 0.10]} />
        <meshStandardMaterial
          color="#4a2822"
          roughness={0.7}
        />
      </mesh>

      <mesh position={[0, height / 2 - 0.12, 0.30]}>
        <boxGeometry args={[width, 0.20, 0.12]} />
        <meshStandardMaterial
          color="#4d3028"
          roughness={0.65}
        />
      </mesh>

      <mesh position={[0, -height / 2 + 0.12, 0.30]}>
        <boxGeometry args={[width, 0.20, 0.12]} />
        <meshStandardMaterial
          color="#4d3028"
          roughness={0.65}
        />
      </mesh>

      <mesh position={[side * (width / 2 - 0.08), 0, 0.31]}>
        <boxGeometry args={[0.16, height, 0.12]} />
        <meshStandardMaterial
          color="#4d3028"
          roughness={0.65}
        />
      </mesh>

      <mesh position={[-side * (width / 2 - 0.08), 0, 0.31]}>
        <boxGeometry args={[0.16, height, 0.12]} />
        <meshStandardMaterial
          color="#4d3028"
          roughness={0.65}
        />
      </mesh>
    </group>
  );
}



function PerformerEntryCurtain({
  position,
}: {
  position: [number, number, number];
}) {
  const height = 6.6;
  const panelWidth = 1.05;

  const makePanel = (panelSide: -1 | 1) => {
    const panelX = panelSide * 0.76;

    return (
      <group
        key={panelSide}
        position={[panelX, 0, 0]}
        rotation={[0, panelSide * -0.42, 0]}
      >
        <mesh position={[0, height / 2, 0]}>
          <boxGeometry args={[panelWidth, height, 0.16]} />
          <meshStandardMaterial
            color="#52243f"
            roughness={0.96}
            side={THREE.DoubleSide}
          />
        </mesh>

        {Array.from({ length: 11 }).map((_, index) => {
          const x = -panelWidth / 2 + (index / 10) * panelWidth;

          return (
            <mesh
              key={index}
              position={[x, height / 2, 0.095]}
            >
              <boxGeometry args={[0.075, height * 0.97, 0.055]} />
              <meshStandardMaterial
                color={index % 2 === 0 ? "#8a496d" : "#351d34"}
                roughness={0.94}
                side={THREE.DoubleSide}
              />
            </mesh>
          );
        })}

        <mesh position={[0, height - 0.10, 0.15]}>
          <boxGeometry args={[panelWidth + 0.08, 0.16, 0.10]} />
          <meshStandardMaterial color="#b18a55" metalness={0.6} />
        </mesh>

        <mesh position={[0, 0.10, 0.15]}>
          <boxGeometry args={[panelWidth + 0.08, 0.16, 0.10]} />
          <meshStandardMaterial color="#b18a55" metalness={0.6} />
        </mesh>

        <mesh position={[0, height * 0.42, 0.19]}>
          <torusGeometry args={[0.16, 0.035, 8, 20]} />
          <meshStandardMaterial
            color="#d5ad6b"
            metalness={0.75}
            roughness={0.3}
          />
        </mesh>
      </group>
    );
  };

  return (
    <group position={position}>
      {/* Dark backstage opening */}
      <mesh position={[0, height / 2, -0.13]}>
        <boxGeometry args={[1.55, height, 0.12]} />
        <meshStandardMaterial
          color="#05050a"
          roughness={1}
        />
      </mesh>

      {/* Curtain support */}
      <mesh position={[0, height + 0.12, 0]}>
        <boxGeometry args={[3.0, 0.16, 0.32]} />
        <meshStandardMaterial
          color="#25202a"
          metalness={0.55}
          roughness={0.45}
        />
      </mesh>

      {/* Upper entrance valance */}
      <ReferenceStageCurtain
        width={2.9}
        height={0.72}
        position={[0, height + 0.50, 0.04]}
        color="#754767"
        darkColor="#382238"
        folds={16}
      />

      {/* Left and right parted curtain panels */}
      {makePanel(-1)}
      {makePanel(1)}

      {/* Gold entrance frame */}
      {[-1, 1].map((frameSide) => (
        <mesh
          key={frameSide}
          position={[frameSide * 1.48, height / 2, 0.13]}
        >
          <boxGeometry args={[0.09, height + 0.05, 0.12]} />
          <meshStandardMaterial
            color="#b58b52"
            metalness={0.7}
            roughness={0.32}
          />
        </mesh>
      ))}

      {/* Warm backstage light */}
      <pointLight
        position={[0, 2.5, -0.8]}
        color="#e5a66a"
        intensity={1.5}
        distance={5}
      />
    </group>
  );
}



function StageCornerSpeaker({ side }: { side: -1 | 1 }) {
  const cabinetCount = 4;

  return (
    <group
      position={[side * 15.45, 7.35, -1.65]}
      rotation={[0, side * 0.28, side * -0.06]}
    >
      {/* Heavy suspension bracket */}
      <mesh position={[0, 0.65, -0.12]}>
        <boxGeometry args={[0.16, 1.35, 0.22]} />
        <meshStandardMaterial
          color="#17191d"
          metalness={0.8}
          roughness={0.3}
        />
      </mesh>

      <mesh position={[0, 1.28, -0.12]}>
        <boxGeometry args={[1.05, 0.14, 0.32]} />
        <meshStandardMaterial
          color="#292b30"
          metalness={0.8}
          roughness={0.32}
        />
      </mesh>

      {/* Speaker array */}
      {Array.from({ length: cabinetCount }).map((_, index) => {
        const y = 0.55 - index * 0.82;

        return (
          <group
            key={index}
            position={[0, y, 0]}
            rotation={[0, 0, index * 0.025]}
          >
            {/* Main cabinet */}
            <mesh>
              <boxGeometry args={[1.05, 0.76, 0.62]} />
              <meshStandardMaterial
                color="#17191e"
                metalness={0.55}
                roughness={0.42}
              />
            </mesh>

            {/* Front grille */}
            <mesh position={[0, 0, 0.319]}>
              <boxGeometry args={[0.91, 0.64, 0.035]} />
              <meshStandardMaterial
                color="#30343b"
                metalness={0.72}
                roughness={0.55}
              />
            </mesh>

            {/* Woofer details */}
            {[-0.21, 0.21].map((wooferY) => (
              <group
                key={wooferY}
                position={[0, wooferY, 0.345]}
              >
                <mesh>
                  <circleGeometry args={[0.155, 24]} />
                  <meshStandardMaterial
                    color="#090b0f"
                    metalness={0.35}
                    roughness={0.75}
                  />
                </mesh>

                <mesh position={[0, 0, 0.012]}>
                  <ringGeometry args={[0.105, 0.135, 24]} />
                  <meshStandardMaterial
                    color="#62666d"
                    metalness={0.8}
                    roughness={0.35}
                  />
                </mesh>

                <mesh position={[0, 0, 0.018]}>
                  <circleGeometry args={[0.055, 20]} />
                  <meshStandardMaterial
                    color="#252932"
                    metalness={0.7}
                    roughness={0.4}
                  />
                </mesh>
              </group>
            ))}

            {/* Cabinet edge details */}
            {[-1, 1].map((edge) => (
              <mesh
                key={edge}
                position={[edge * 0.48, 0, 0.34]}
              >
                <boxGeometry args={[0.025, 0.65, 0.025]} />
                <meshStandardMaterial
                  color="#8a8d93"
                  metalness={0.85}
                  roughness={0.3}
                />
              </mesh>
            ))}

            {/* Cabinet mounting joints */}
            {[-0.42, 0.42].map((x) => (
              <mesh
                key={x}
                position={[x, -0.39, -0.05]}
              >
                <boxGeometry args={[0.08, 0.12, 0.48]} />
                <meshStandardMaterial
                  color="#656971"
                  metalness={0.85}
                  roughness={0.3}
                />
              </mesh>
            ))}
          </group>
        );
      })}

      {/* Lower hanging support */}
      <mesh position={[0, -1.25, -0.12]}>
        <boxGeometry args={[1.12, 0.12, 0.35]} />
        <meshStandardMaterial
          color="#202329"
          metalness={0.8}
          roughness={0.35}
        />
      </mesh>

      {/* Small status indicator */}
      <mesh position={[0, 0.95, 0.35]}>
        <boxGeometry args={[0.12, 0.025, 0.025]} />
        <meshStandardMaterial
          color="#e5b96c"
          emissive="#d59b42"
          emissiveIntensity={1.5}
        />
      </mesh>
    </group>
  );
}


function StageSideStairs({ side }: { side: -1 | 1 }) {
  return (
    <group position={[side * 14.55, 0, 0]}>
      {Array.from({ length: 6 }).map((_, index) => {
        const stairBottom = -1.525;
        const treadRise = (1.525 + 0.63) / 6;
        const top = stairBottom + (index + 1) * treadRise;
        const z = 3.46 - index * 0.42;
        return (
          <group key={index} position={[0, 0, z]}>
            <mesh position={[0, top - treadRise / 2, 0]}>
              <boxGeometry args={[1.34, treadRise, 0.44]} />
              <meshStandardMaterial color="#71331f" roughness={0.7} />
            </mesh>
            <mesh position={[0, top + 0.012, 0]}>
              <boxGeometry args={[1.36, 0.035, 0.45]} />
              <meshStandardMaterial color="#b66b32" metalness={0.25} roughness={0.48} />
            </mesh>
          </group>
        );
      })}
      <mesh position={[0, 0.60, 0.88]}>
        <boxGeometry args={[1.48, 0.06, 0.5]} />
        <meshStandardMaterial color="#4a2925" roughness={0.7} />
      </mesh>
    </group>
  );
}

function Stage() {
  const STAGE_WIDTH = 27.8;
  const SIDE_GATE_WIDTH = STAGE_WIDTH * 0.15;
  const PERFORMANCE_WIDTH = STAGE_WIDTH * 0.70;

  const STAGE_DEPTH = 8.2;
  const STAGE_HEIGHT = 8.2;
  const BACK_WALL_Z = -4.45;
  const CURTAIN_Z = -3.95;

  return (
    <group position={[0, 1.525, -15]} scale={[1.1, 1, 1]}>
      {/* Deep stage platform */}
      <mesh position={[0, 0.28, -0.85]}>
        <boxGeometry args={[STAGE_WIDTH, 0.56, STAGE_DEPTH]} />
        <meshStandardMaterial
          color="#201d20"
          roughness={0.62}
          metalness={0.12}
        />
      </mesh>

      {/* Stage surface */}
      <mesh position={[0, 0.59, -0.85]}>
        <boxGeometry args={[STAGE_WIDTH - 0.2, 0.08, STAGE_DEPTH - 0.2]} />
        <meshStandardMaterial
          color="#17191d"
          roughness={0.68}
          metalness={0.16}
        />
      </mesh>

      {/* Stage front fascia */}
      <mesh position={[0, -0.7625, 2.48]}>
        <boxGeometry args={[STAGE_WIDTH + 0.15, 1.525, 0.22]} />
        <meshStandardMaterial
          color="#873819"
          roughness={0.65}
        />
      </mesh>

      <mesh position={[0, -1.5, 2.61]}>
        <boxGeometry args={[STAGE_WIDTH + 0.2, 0.12, 0.28]} />
        <meshStandardMaterial
          color="#b66b32"
          metalness={0.58}
          roughness={0.35}
        />
      </mesh>

      <StageSideStairs side={-1} />
      <StageSideStairs side={1} />

      {/* Recessed rear stage wall */}
      <mesh position={[0, 4.3, BACK_WALL_Z]}>
        <boxGeometry args={[STAGE_WIDTH, 8.6, 0.42]} />
        <meshStandardMaterial
          color="#101018"
          roughness={0.95}
        />
      </mesh>

      {/* Dark space behind the main curtain */}
      <mesh position={[0, 4.3, -4.19]}>
        <boxGeometry args={[PERFORMANCE_WIDTH + 0.8, 7.8, 0.12]} />
        <meshStandardMaterial
          color="#050a12"
          roughness={1}
        />
      </mesh>

      {/* Left orange entrance gate */}
      <ReferenceStageOrangeWing
        side={-1}
        width={SIDE_GATE_WIDTH}
        height={STAGE_HEIGHT}
      />

      {/* Right orange entrance gate */}
      <ReferenceStageOrangeWing
        side={1}
        width={SIDE_GATE_WIDTH}
        height={STAGE_HEIGHT}
      />

      {/* Deep left side wall */}
      <group position={[-16.35, 4.0, -0.9]}>
        <mesh>
          <boxGeometry args={[0.35, 8.0, 7.4]} />
          <meshStandardMaterial
            color="#78351f"
            roughness={0.76}
          />
        </mesh>

        {Array.from({ length: 9 }).map((_, index) => (
          <mesh
            key={index}
            position={[0.19, -3.5 + index * 0.88, 0]}
          >
            <boxGeometry args={[0.035, 0.045, 7.1]} />
            <meshStandardMaterial color="#b15b2a" />
          </mesh>
        ))}
      </group>

      {/* Deep right side wall */}
      <group position={[16.35, 4.0, -0.9]}>
        <mesh>
          <boxGeometry args={[0.35, 8.0, 7.4]} />
          <meshStandardMaterial
            color="#78351f"
            roughness={0.76}
          />
        </mesh>

        {Array.from({ length: 9 }).map((_, index) => (
          <mesh
            key={index}
            position={[-0.19, -3.5 + index * 0.88, 0]}
          >
            <boxGeometry args={[0.035, 0.045, 7.1]} />
            <meshStandardMaterial color="#b15b2a" />
          </mesh>
        ))}
      </group>

      {/* Inner stage wing structures */}
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[side * 11.72, 4.0, -0.85]}
        >
          <mesh
            position={[0, 0, -0.5]}
            rotation={[0, side * -0.08, 0]}
          >
            <boxGeometry args={[0.28, 8.0, 6.8]} />
            <meshStandardMaterial
              color="#25202a"
              roughness={0.86}
            />
          </mesh>

          <mesh position={[side * 0.16, 0, -0.5]}>
            <boxGeometry args={[0.06, 7.7, 6.5]} />
            <meshStandardMaterial
              color="#6b4149"
              roughness={0.85}
            />
          </mesh>

          <mesh position={[side * 0.2, 0, -0.5]}>
            <boxGeometry args={[0.04, 7.9, 0.08]} />
            <meshStandardMaterial
              color="#b78b58"
              metalness={0.65}
              roughness={0.38}
            />
          </mesh>
        </group>
      ))}

      {/* Purple upper curtain */}
      <ReferenceStageCurtain
        width={30.0}
        height={1.85}
        position={[0, 8.65, CURTAIN_Z]}
        color="#806a7a"
        darkColor="#493744"
        folds={64}
      />

      {/* Upper purple curtain pelmet */}
      <mesh position={[0, 9.68, CURTAIN_Z - 0.05]}>
        <boxGeometry args={[STAGE_WIDTH, 0.28, 0.75]} />
        <meshStandardMaterial
          color="#362538"
          roughness={0.9}
        />
      </mesh>

      {/* Purple curtain side borders */}
      <ReferenceStageCurtain
        width={1.35}
        height={7.8}
        position={[-11.9, 4.35, -3.25]}
        color="#705768"
        darkColor="#30252f"
        folds={12}
      />

      <ReferenceStageCurtain
        width={1.35}
        height={7.8}
        position={[11.9, 4.35, -3.25]}
        color="#705768"
        darkColor="#30252f"
        folds={12}
      />

      {/* Main recessed blue curtain */}
      <ReferenceStageCurtain
        width={PERFORMANCE_WIDTH}
        height={6.45}
        position={[0, 4.05, CURTAIN_Z]}
        color="#06445f"
        darkColor="#021c2b"
        folds={72}
      />

      <PerformerEntryCurtain position={[-11.5, 0.65, -1.25]} />
      <PerformerEntryCurtain position={[11.5, 0.65, -1.25]} />

      {/* Bottom curtain weight */}
      <mesh position={[0, 0.82, CURTAIN_Z + 0.12]}>
        <boxGeometry args={[PERFORMANCE_WIDTH, 0.13, 0.2]} />
        <meshStandardMaterial
          color="#061a29"
          roughness={0.95}
        />
      </mesh>

      {/* Side entrance curtains */}
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[side * 13.95, 0.4, -2.1]}
        >
          <ReferenceStageCurtain
            width={1.15}
            height={7.7}
            position={[0, 3.85, 0]}
            color="#705768"
            darkColor="#30252f"
            folds={10}
          />

          <mesh position={[side * 0.72, 3.85, -0.1]}>
            <boxGeometry args={[0.16, 7.8, 0.25]} />
            <meshStandardMaterial
              color="#b08a5a"
              metalness={0.6}
              roughness={0.38}
            />
          </mesh>
        </group>
      ))}

      {/* Stage floor perspective strips */}
      {Array.from({ length: 7 }).map((_, index) => (
        <mesh
          key={index}
          position={[0, 0.645, 2.0 - index * 0.88]}
        >
          <boxGeometry args={[32.4, 0.012, 0.025]} />
          <meshStandardMaterial
            color="#51434a"
            roughness={0.55}
          />
        </mesh>
      ))}

      {/* Side floor perspective edges */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * 16.0, 0.65, -0.85]}
        >
          <boxGeometry args={[0.045, 0.025, 7.7]} />
          <meshStandardMaterial
            color="#a27a4e"
            metalness={0.5}
            roughness={0.4}
          />
        </mesh>
      ))}

      {/* Top stage lighting truss */}
      <group position={[0, 9.95, -2.9]}>
        <mesh>
          <boxGeometry args={[36.5, 0.24, 0.42]} />
          <meshStandardMaterial
            color="#151820"
            metalness={0.65}
            roughness={0.42}
          />
        </mesh>

        {Array.from({ length: 16 }).map((_, index) => (
          <group
            key={index}
            position={[-14.7 + index * 1.96, -0.18, 0.25]}
          >
            <mesh>
              <boxGeometry args={[0.36, 0.16, 0.32]} />
              <meshStandardMaterial
                color="#252a32"
                metalness={0.65}
                roughness={0.35}
              />
            </mesh>

            <spotLight
              position={[0, -0.12, 0.1]}
              color="#d7dfff"
              intensity={3.5}
              angle={0.42}
              penumbra={0.8}
              distance={14}
            />
          </group>
        ))}
      </group>

      {/* Warm stage lighting */}
      <spotLight
        position={[0, 9.0, 2.5]}
        angle={0.58}
        penumbra={0.65}
        intensity={85}
        distance={24}
        color="#ffe1b2"
      />

      {/* Blue centre spotlight */}
      <spotLight
        position={[0, 7.5, 0.5]}
        angle={0.48}
        penumbra={0.85}
        intensity={22}
        distance={20}
        color="#527dff"
      />

      <pointLight
        position={[0, 1.2, -1.5]}
        color="#467cff"
        intensity={4}
        distance={9}
        decay={2}
      />

      {/* Orange entrance lighting */}
      <pointLight
        position={[-14.0, 4.0, 0.0]}
        color="#ff702e"
        intensity={2.5}
        distance={9}
      />

      <pointLight
        position={[14.0, 4.0, 0.0]}
        color="#ff702e"
        intensity={2.5}
        distance={9}
      />


      {/* Heavy suspended stage PA speakers */}
      <StageCornerSpeaker side={-1} />
      <StageCornerSpeaker side={1} />

      {/* Performers */}
      <Suspense fallback={null}>
        <OperaEnsemble />
      </Suspense>
    </group>
  );
}



function Door({
  position,
  rotation = 0,
  scale = 1,
}: {
  position: [number, number, number];
  rotation?: number;
  scale?: number;
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]} scale={scale}>
      <mesh position={[0, 1.48, -0.035]}>
        <boxGeometry args={[2.05, 3.0, 0.20]} />
        <meshStandardMaterial color="#b18a55" metalness={0.65} roughness={0.4} />
      </mesh>

      <mesh position={[0, 1.48, 0.085]}>
        <boxGeometry args={[1.82, 2.78, 0.12]} />
        <meshStandardMaterial color="#39252a" roughness={0.55} />
      </mesh>

      {[-0.43, 0.43].map((x) => (
        <mesh key={x} position={[x, 1.48, 0.16]}>
          <boxGeometry args={[0.72, 2.58, 0.055]} />
          <meshStandardMaterial color="#56372d" roughness={0.6} />
        </mesh>
      ))}

      <mesh position={[0, 2.72, 0.20]}>
        <boxGeometry args={[1.65, 0.08, 0.06]} />
        <meshStandardMaterial color={GOLD} metalness={0.75} />
      </mesh>

      <mesh position={[0, 0.24, 0.20]}>
        <boxGeometry args={[1.65, 0.08, 0.06]} />
        <meshStandardMaterial color={GOLD} metalness={0.75} />
      </mesh>

      <mesh position={[0.72, 1.48, 0.25]}>
        <sphereGeometry args={[0.065, 8, 8]} />
        <meshStandardMaterial color="#f6d58e" metalness={0.85} roughness={0.2} />
      </mesh>

      <mesh position={[-0.72, 1.48, 0.25]}>
        <sphereGeometry args={[0.065, 8, 8]} />
        <meshStandardMaterial color="#f6d58e" metalness={0.85} roughness={0.2} />
      </mesh>

      <mesh position={[0, 3.12, 0.12]}>
        <boxGeometry args={[2.18, 0.12, 0.28]} />
        <meshStandardMaterial color={GOLD} metalness={0.7} />
      </mesh>
    </group>
  );
}

function RearEntranceDoors() {
  return (
    <group>
      <Door position={[-5.5, 0.05, 46.05]} />
      <Door position={[5.5, 0.05, 46.05]} />
    </group>
  );
}

function SideWallDoorSystem() {
  const doorRows = [
    { level: "main", baseY: 0.05, z: 17.5 },
    { level: "main", baseY: 0.05, z: 30.0 },
    { level: "first", baseY: 6.65 + FIRST_BALCONY_LIFT, z: 5.5 + FIRST_BALCONY_REAR_SHIFT },
    { level: "first", baseY: 6.65 + FIRST_BALCONY_LIFT, z: 19.0 + FIRST_BALCONY_REAR_SHIFT },
    { level: "second", baseY: 11.85 + SECOND_BALCONY_LIFT, z: 7.0 + SECOND_BALCONY_REAR_SHIFT },
    { level: "second", baseY: 11.85 + SECOND_BALCONY_LIFT, z: 21.0 + SECOND_BALCONY_REAR_SHIFT },
  ];

  const wallMinY = -25.35;
  const wallMaxY = 25.65;
  const wallMinZ = -37.0;
  const wallMaxZ = 37.0;
  const doorWidth = 2.12;
  const doorHeight = 3.12;

  return (
    <>
      {[-1, 1].map((side) => {
        const wallAngle = side * 0.135;
        const yCuts = [wallMinY, wallMaxY];
        const zCuts = [wallMinZ, wallMaxZ];

        doorRows.forEach((door) => {
          const localY = door.baseY - 25.35;
          const localZ = door.z - 11.5;
          yCuts.push(localY, localY + doorHeight);
          zCuts.push(localZ - doorWidth / 2, localZ + doorWidth / 2);
        });

        const uniqueSorted = (values: number[]) =>
          [...new Set(values.map((value) => Number(value.toFixed(3))))].sort((a, b) => a - b);
        const ys = uniqueSorted(yCuts);
        const zs = uniqueSorted(zCuts);

        return (
          <group
            key={`side-wall-${side}`}
            position={[side * 30.0, 25.35, 11.5]}
            rotation={[0, wallAngle, 0]}
          >
            {ys.slice(0, -1).flatMap((y0, yi) =>
              zs.slice(0, -1).map((z0, zi) => {
                const y1 = ys[yi + 1];
                const z1 = zs[zi + 1];
                const centerY = (y0 + y1) / 2;
                const centerZ = (z0 + z1) / 2;
                const isDoorOpening = doorRows.some((door) => {
                  const doorY = door.baseY - 25.35;
                  const doorZ = door.z - 11.5;
                  return (
                    centerY > doorY - 0.001 &&
                    centerY < doorY + doorHeight + 0.001 &&
                    centerZ > doorZ - doorWidth / 2 + 0.001 &&
                    centerZ < doorZ + doorWidth / 2 - 0.001
                  );
                });
                if (isDoorOpening) return null;
                return (
                  <mesh
                    key={`wall-panel-${yi}-${zi}`}
                    position={[0, centerY, centerZ]}
                  >
                    <boxGeometry args={[0.5, y1 - y0, z1 - z0]} />
                    <meshStandardMaterial color="#593329" roughness={0.82} />
                  </mesh>
                );
              })
            )}

            {doorRows.map((door) => (
              <group
                key={`${door.level}-${door.z}`}
                position={[0, door.baseY - 25.35, door.z - 11.5]}
                rotation={[0, side * Math.PI / 2, 0]}
              >
                <Door position={[0, 0, 0]} scale={0.98} />
                <mesh position={[0, 3.34, 0.08]}>
                  <boxGeometry args={[2.22, 0.16, 0.22]} />
                  <meshStandardMaterial color="#c69b5d" metalness={0.72} roughness={0.3} />
                </mesh>
                <mesh position={[0, -0.03, 0.1]}>
                  <boxGeometry args={[2.2, 0.12, 0.34]} />
                  <meshStandardMaterial color="#33252a" roughness={0.8} />
                </mesh>
                <pointLight position={[0, 3.55, 0.55]} color="#ffd58c" intensity={0.55} distance={4} />
              </group>
            ))}
          </group>
        );
      })}
    </>
  );
}

function WallSpeaker({
  position,
  rotation = 0,
}: {
  position: [number, number, number];
  rotation?: number;
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh>
        <boxGeometry args={[0.65, 1.15, 0.38]} />
        <meshStandardMaterial color="#17191d" roughness={0.4} metalness={0.3} />
      </mesh>

      <mesh position={[0, 0.23, 0.205]}>
        <circleGeometry args={[0.19, 12]} />
        <meshStandardMaterial color="#383a40" />
      </mesh>

      <mesh position={[0, -0.23, 0.205]}>
        <circleGeometry args={[0.13, 12]} />
        <meshStandardMaterial color="#4b4d53" />
      </mesh>

      <mesh position={[0, 0, 0.215]}>
        <boxGeometry args={[0.48, 0.035, 0.025]} />
        <meshStandardMaterial color="#77777b" metalness={0.8} />
      </mesh>
    </group>
  );
}

function SideWallSpeakers() {
  return (
    <group>
      {[-1, 1].map((side) => (
        <group key={side}>
          {[-7, 1, 9].map((z) => (
            <WallSpeaker
              key={z}
              position={[side * 15.48, 3.8, z]}
              rotation={side === 1 ? -Math.PI / 2 : Math.PI / 2}
            />
          ))}
        </group>
      ))}
    </group>
  );
}

function WallSconce({
  position,
  rotation = 0,
}: {
  position: [number, number, number];
  rotation?: number;
}) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh>
        <boxGeometry args={[0.42, 0.58, 0.16]} />
        <meshStandardMaterial color="#8c693d" metalness={0.75} roughness={0.3} />
      </mesh>

      <mesh position={[0, 0.02, 0.12]}>
        <capsuleGeometry args={[0.105, 0.24, 4, 8]} />
        <meshStandardMaterial
          color="#ffe3ad"
          emissive="#ffbd69"
          emissiveIntensity={2.3}
          roughness={0.25}
        />
      </mesh>

      <mesh position={[0, 0.34, 0]}>
        <sphereGeometry args={[0.075, 8, 8]} />
        <meshStandardMaterial color={GOLD} metalness={0.8} />
      </mesh>
    </group>
  );
}

function AuditoriumWallLights() {
  const sidePositions = [
    { y: 3.1, z: -9 },
    { y: 3.1, z: -3 },
    { y: 3.1, z: 3 },
    { y: 3.1, z: 10 },
    { y: 7.7 + FIRST_BALCONY_LIFT, z: -7 + FIRST_BALCONY_REAR_SHIFT },
    { y: 7.7 + FIRST_BALCONY_LIFT, z: 0 + FIRST_BALCONY_REAR_SHIFT },
    { y: 7.7 + FIRST_BALCONY_LIFT, z: 10 + FIRST_BALCONY_REAR_SHIFT },
    { y: 12.9 + SECOND_BALCONY_LIFT, z: -6 + SECOND_BALCONY_REAR_SHIFT },
    { y: 12.9 + SECOND_BALCONY_LIFT, z: 2 + SECOND_BALCONY_REAR_SHIFT },
    { y: 12.9 + SECOND_BALCONY_LIFT, z: 10 + SECOND_BALCONY_REAR_SHIFT },
  ];

  return (
    <group>
      {[-1, 1].map((side) => (
        <group key={side}>
          {sidePositions.map((item, index) => (
            <WallSconce
              key={index}
              position={[side * 19.65, item.y, item.z]}
              rotation={side === 1 ? -Math.PI / 2 : Math.PI / 2}
            />
          ))}
        </group>
      ))}

      {[-10, 0, 10].map((x) => (
        <WallSconce
          key={x}
          position={[x, 3.4, 17.18]}
          rotation={Math.PI}
        />
      ))}
    </group>
  );
}

function BalconyStructure({ seats }: { seats: SeatInfo[] }) {
  const soffitGeometry = useMemo(() => {
    const computeTierSlope = (
      levelName: SeatLevel,
      fallbackFrontY: number,
      fallbackSlope: number,
      fallbackFrontZ: number
    ) => {
      const tierSeats = seats.filter((s) => s.level === levelName);

      if (tierSeats.length === 0) {
        return {
          frontY: fallbackFrontY,
          slope: fallbackSlope,
          frontZ: fallbackFrontZ,
          rearZ: 17.35,
        };
      }

      let minZ = Infinity;
      let minZMinY = Infinity;
      let maxZ = -Infinity;
      let maxZMinY = Infinity;

      tierSeats.forEach((s) => {
        const [, y, z] = s.position;

        if (z < minZ + 0.4) {
          minZ = Math.min(minZ, z);
          minZMinY = Math.min(minZMinY, y);
        }

        if (z > maxZ - 0.4) {
          maxZ = Math.max(maxZ, z);
          maxZMinY = Math.min(maxZMinY, y);
        }
      });

      const spanZ = Math.max(maxZ - minZ, 1);
      const slope = Math.max(0.22, (maxZMinY - minZMinY) / spanZ);

      return {
        frontY: minZMinY - 0.28,
        slope,
        frontZ: minZ - 0.45,
        rearZ: maxZ + 1.45,
      };
    };

    const fb = computeTierSlope(
      "First Balcony",
      5.55 + FIRST_BALCONY_LIFT,
      0.30,
      -0.15
    );

    const sb = computeTierSlope(
      "Second Balcony",
      10.65 + SECOND_BALCONY_LIFT,
      0.34,
      2.35
    );

    const buildSoffit = (
      frontZ: number,
      frontY: number,
      slope: number,
      rearZ: number
    ) => {
      const lengthZ = rearZ - frontZ;
      const angle = Math.atan(slope);
      const centerZ = (frontZ + rearZ) / 2;
      const centerY = frontY + (lengthZ / 2) * slope;
      const slantLength = Math.hypot(lengthZ, lengthZ * slope);

      return {
        frontZ,
        frontY,
        angle,
        centerZ,
        centerY,
        slantLength,
        ribOffsets: [0.22, 0.45, 0.68, 0.9],
      };
    };

    return {
      first: buildSoffit(fb.frontZ, fb.frontY, fb.slope, fb.rearZ),
      second: buildSoffit(sb.frontZ, sb.frontY, sb.slope, sb.rearZ),
    };
  }, [seats]);

  const { first, second } = soffitGeometry;

  return (
    <group>
      <group
        position={[0, first.centerY, first.centerZ]}
        rotation={[-first.angle, 0, 0]}
      >
        <mesh>
          <boxGeometry args={[46.0, 0.22, first.slantLength]} />
          <meshStandardMaterial color="#4a3545" roughness={0.72} />
        </mesh>

        <mesh position={[0, -0.12, 0]}>
          <boxGeometry args={[45.5, 0.05, first.slantLength - 0.2]} />
          <meshStandardMaterial color="#5c4255" roughness={0.68} />
        </mesh>

        {first.ribOffsets.map((t) => {
          const localZ = -first.slantLength / 2 + t * first.slantLength;

          return (
            <group key={`fb-rib-${t}`} position={[0, -0.16, localZ]}>
              <mesh>
                <boxGeometry args={[45.4, 0.06, 0.24]} />
                <meshStandardMaterial color="#382835" roughness={0.72} />
              </mesh>

              <mesh position={[0, -0.035, 0]}>
                <boxGeometry args={[45.2, 0.02, 0.08]} />
                <meshStandardMaterial
                  color={GOLD}
                  emissive="#8a6530"
                  emissiveIntensity={0.35}
                  metalness={0.65}
                  roughness={0.35}
                />
              </mesh>
            </group>
          );
        })}
      </group>

      <mesh position={[0, first.frontY + 0.04, first.frontZ]}>
        <boxGeometry args={[46.0, 0.34, 0.42]} />
        <meshStandardMaterial color="#4d3748" roughness={0.68} />
      </mesh>

      <mesh position={[0, first.frontY - 0.14, first.frontZ]}>
        <boxGeometry args={[46.0, 0.05, 0.45]} />
        <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.32} />
      </mesh>

      <mesh position={[0, first.frontY + 0.21, first.frontZ]}>
        <boxGeometry args={[46.0, 0.05, 0.45]} />
        <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.32} />
      </mesh>

      <group
        position={[0, second.centerY, second.centerZ]}
        rotation={[-second.angle, 0, 0]}
      >
        <mesh>
          <boxGeometry args={[46.0, 0.22, second.slantLength]} />
          <meshStandardMaterial color="#443140" roughness={0.72} />
        </mesh>

        <mesh position={[0, -0.12, 0]}>
          <boxGeometry args={[45.5, 0.05, second.slantLength - 0.2]} />
          <meshStandardMaterial color="#553d4f" roughness={0.68} />
        </mesh>

        {second.ribOffsets.map((t) => {
          const localZ = -second.slantLength / 2 + t * second.slantLength;

          return (
            <group key={`sb-rib-${t}`} position={[0, -0.16, localZ]}>
              <mesh>
                <boxGeometry args={[45.4, 0.06, 0.24]} />
                <meshStandardMaterial color="#332430" roughness={0.72} />
              </mesh>

              <mesh position={[0, -0.035, 0]}>
                <boxGeometry args={[45.2, 0.02, 0.08]} />
                <meshStandardMaterial
                  color={GOLD}
                  emissive="#8a6530"
                  emissiveIntensity={0.35}
                  metalness={0.65}
                  roughness={0.35}
                />
              </mesh>
            </group>
          );
        })}
      </group>

      <mesh position={[0, second.frontY + 0.04, second.frontZ]}>
        <boxGeometry args={[46.0, 0.34, 0.42]} />
        <meshStandardMaterial color="#473342" roughness={0.68} />
      </mesh>

      <mesh position={[0, second.frontY - 0.14, second.frontZ]}>
        <boxGeometry args={[46.0, 0.05, 0.45]} />
        <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.32} />
      </mesh>

      <mesh position={[0, second.frontY + 0.21, second.frontZ]}>
        <boxGeometry args={[46.0, 0.05, 0.45]} />
        <meshStandardMaterial color={GOLD} metalness={0.7} roughness={0.32} />
      </mesh>

      <BalconyRails first={first} second={second} />
    </group>
  );
}

function AuditoriumShell() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.25, 0]}>
        <shapeGeometry
          args={[
            (() => {
              const shape = new THREE.Shape();
              shape.moveTo(-25.5, 25.5);
              shape.lineTo(25.5, 25.5);
              shape.lineTo(35.5, -48.5);
              shape.lineTo(-35.5, -48.5);
              shape.closePath();
              return shape;
            })(),
          ]}
        />
        <meshStandardMaterial color="#302832" roughness={0.92} side={THREE.DoubleSide} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, -10.85]}>
        <planeGeometry args={[31.5, 3.0]} />
        <meshStandardMaterial color="#171619" roughness={0.96} />
      </mesh>

      <SideWallDoorSystem />

      <mesh position={[0, 25.35, 46.5]}>
        <boxGeometry args={[71.0, 51, 0.5]} />
        <meshStandardMaterial color="#49313c" roughness={0.84} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 50.85, 0]}>
        <shapeGeometry
          args={[
            (() => {
              const shape = new THREE.Shape();
              shape.moveTo(-25.5, 25.5);
              shape.lineTo(25.5, 25.5);
              shape.lineTo(35.5, -48.5);
              shape.lineTo(-35.5, -48.5);
              shape.closePath();
              return shape;
            })(),
          ]}
        />
        <meshStandardMaterial color="#a99b8c" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>

      {Array.from({ length: 25 }).map((_, index) => {
        const z = -21 + index * 2.8;
        const ribWidth = THREE.MathUtils.lerp(51.0, 70.0, THREE.MathUtils.clamp((z + 21) / 67.2, 0, 1));
        return (
          <group key={`ceiling-bay-${index}`} position={[0, 50.59, z]}>
            <mesh>
              <boxGeometry args={[ribWidth, 0.08, 0.16]} />
              <meshStandardMaterial color="#665d56" roughness={0.85} />
            </mesh>
            {[-12.5, -7.5, -2.5, 2.5, 7.5, 12.5].map((x) => (
              <mesh key={x} position={[x, -0.07, 0.03]}>
                <boxGeometry args={[1.45, 0.055, 1.15]} />
                <meshStandardMaterial color="#242329" roughness={0.95} />
              </mesh>
            ))}
          </group>
        );
      })}

      {[-22.6, 22.6].map((x) => (
        <group key={x}>
          {[-12, -4, 4, 12, 20, 28, 36, 42].map((z) => (
            <group key={z} position={[x, 8.5, z]}>
              <mesh>
                <boxGeometry args={[0.12, 12.5, 2.4]} />
                <meshStandardMaterial color="#704951" />
              </mesh>
              <mesh position={[0, 0, 0.08]}>
                <boxGeometry args={[0.15, 0.22, 0.22]} />
                <meshStandardMaterial color={GOLD} metalness={0.7} />
              </mesh>
            </group>
          ))}
        </group>
      ))}

      <RearEntranceDoors />
      <SideWallSpeakers />
      <AuditoriumWallLights />
    </group>
  );
}

function BalconyRails({
  first,
  second,
}: {
  first: { frontY: number; frontZ: number };
  second: { frontY: number; frontZ: number };
}) {
  const railLevels = [
    { y: first.frontY + 0.68, z: first.frontZ - 0.12 },
    { y: second.frontY + 0.68, z: second.frontZ - 0.12 },
  ];

  return (
    <group>
      {railLevels.map((rail, index) => (
        <group key={index} position={[0, rail.y, rail.z]}>
          <mesh>
            <boxGeometry args={[42.0, 0.05, 0.075]} />
            <meshStandardMaterial color={GOLD} metalness={0.75} roughness={0.28} />
          </mesh>

          {Array.from({ length: 57 }).map((_, i) => (
            <mesh key={i} position={[-19.8 + i * 0.70, -0.24, 0]}>
              <boxGeometry args={[0.028, 0.48, 0.04]} />
              <meshStandardMaterial color="#bd9458" metalness={0.7} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function Lights() {
  return (
    <>
      <ambientLight intensity={0.72} />
      <hemisphereLight args={["#f4d8bd", "#493744", 0.72]} />
      <directionalLight position={[0, 22, 5]} intensity={0.65} color="#fff1dc" />
      <directionalLight position={[0, -6, 4]} intensity={0.28} color="#ffd9b3" />
      <directionalLight position={[0, 14, -12]} intensity={0.55} color="#ffd19a" />
    </>
  );
}

const SEAT_VIEW_REFERENCES: Record<string, string> = {
  "Main Floor|Centre": "/seat-views/SAJA_MainCenter_RowA_Seat38.jpg",
  "Main Floor|Left Centre": "/seat-views/SAJA_MainLeft_RowF_Seat25.jpg",
  "Main Floor|Right Centre": "/seat-views/SAJA_MainRight_RowF_Seat50.jpg",
  "Main Floor|Main Terrace Left": "/seat-views/SAJA_MainTerrLeft_RowU_Seat3.jpg",
  "Main Floor|Main Terrace Right": "/seat-views/SAJA_MainTerrRight_RowU_Seat78.jpg",
  "First Balcony|Centre": "/seat-views/SAJA_1stCenter_RowC_Seat144.jpg",
  "First Balcony|Left Centre": "/seat-views/SAJA_1stLeftCent_RowC_Seat124.jpg",
  "First Balcony|Right Centre": "/seat-views/SAJA_1stRightCent_RowC_Seat164.jpg",
  "First Balcony|First Balcony Terrace Left": "/seat-views/SAJA_1stTerrLeft_RowF_Seat104.jpg",
  "First Balcony|First Balcony Terrace Right": "/seat-views/SAJA_1stTerrRight_RowF_Seat163.jpg",
  "Second Balcony|Left": "/seat-views/SAJA_2ndLeft_RowE_Seat107.jpg",
  "Second Balcony|Left Centre": "/seat-views/SAJA_2ndLeftCenter_RowE_Seat227(8).jpg",
  "Second Balcony|Centre": "/seat-views/SAJA_2ndCenter_RowE_Seat247.jpg",
  "Second Balcony|Right Centre": "/seat-views/SAJA_2ndRightCenter_RowE_Seat267.jpg",
  "Second Balcony|Right": "/seat-views/SAJA_2ndRight_RowE_Seat287.jpg",
};

export default function Auditorium3D({
  seats,
  section,
  level = "Main Floor",
  selectedSeatId,
  selectedSeatIds,
  previewSeatId,
  onSelectSeat,
  onToggleSeat,
  onRemoveSeat,
  onClearSelection,
  onChangeLevel,
  onChangePerformance,
  onAddToCart,
  onAddMultipleToCart,
}: Props) {
  const activeLevel =
    level === "Ground Floor"
      ? "Main Floor"
      : level === "Upper Balcony"
        ? "First Balcony"
        : level;
  const [mainFloorArea, setMainFloorArea] = useState<"front" | "back">("front");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const musicStartedRef = useRef(false);
  const [isMusicOn, setIsMusicOn] = useState(false);

  useEffect(() => {
    const audio = new Audio(BACKGROUND_MUSIC_PATH);
    audio.loop = true;
    audio.volume = 0.32;
    audio.preload = "auto";
    audioRef.current = audio;

    let listenersActive = true;
    const removeUnlockListeners = () => {
      if (!listenersActive) return;
      listenersActive = false;
      window.removeEventListener("pointerdown", unlockAudio, true);
      window.removeEventListener("touchstart", unlockAudio, true);
      window.removeEventListener("keydown", unlockAudio, true);
      window.removeEventListener("click", unlockAudio, true);
    };

    const startAudio = () => {
      if (audioRef.current !== audio || musicStartedRef.current) return;
      audio.play().then(() => {
        musicStartedRef.current = true;
        setIsMusicOn(true);
        removeUnlockListeners();
      }).catch(() => {
        musicStartedRef.current = false;
        setIsMusicOn(false);
      });
    };

    const unlockAudio = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.(".music-toggle-btn")) return;
      startAudio();
    };

    window.addEventListener("pointerdown", unlockAudio, true);
    window.addEventListener("touchstart", unlockAudio, true);
    window.addEventListener("keydown", unlockAudio, true);
    window.addEventListener("click", unlockAudio, true);
    startAudio();

    return () => {
      removeUnlockListeners();
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (audioRef.current === audio) audioRef.current = null;
      musicStartedRef.current = false;
    };
  }, []);

  const toggleMusic = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (musicStartedRef.current && !audio.paused) {
      audio.pause();
      musicStartedRef.current = false;
      setIsMusicOn(false);
      return;
    }

    audio.play().then(() => {
      musicStartedRef.current = true;
      setIsMusicOn(true);
    }).catch(() => {
      musicStartedRef.current = false;
      setIsMusicOn(false);
    });
  }, []);

  const elevatedSeats = useMemo(() => {
    const tierMinY = new Map<SeatLevel, number>();

    seats.forEach((seat) => {
      const current = tierMinY.get(seat.level) ?? Infinity;

      if (seat.position[1] < current) {
        tierMinY.set(seat.level, seat.position[1]);
      }
    });

    return seats.map((seat) => {
      const [x, y, z] = seat.position;
      const baseY = tierMinY.get(seat.level) ?? y;
      const localRise = Math.max(0, y - baseY);

      const levelOffset =
        seat.level === "First Balcony"
          ? FIRST_BALCONY_LIFT
          : seat.level === "Second Balcony"
            ? SECOND_BALCONY_LIFT
            : 0;

      const balconySlope = seat.level === "Main Floor" ? 1 : BALCONY_SLOPE_MULTIPLIER;
      const newY = baseY + localRise * balconySlope + levelOffset;
      const rearShift = seat.level === "First Balcony" ? FIRST_BALCONY_REAR_SHIFT : seat.level === "Second Balcony" ? SECOND_BALCONY_REAR_SHIFT : 0;
      const adjustedZ = z + rearShift;

      // Generous wide walking aisles between sections
      let adjustedX = x;
      if (
        seat.section === "Left Centre" ||
        seat.section === "First Balcony Terrace Left"
      ) {
        adjustedX -= 1.45;
      } else if (
        seat.section === "Right Centre" ||
        seat.section === "First Balcony Terrace Right"
      ) {
        adjustedX += 1.45;
      }

      return {
        ...seat,
        position: [adjustedX, newY, adjustedZ] as [number, number, number],
      };
    });
  }, [seats]);

  const visibleSeats = elevatedSeats;

  const motion = useRef<Motion>(makeMotion());

  const [introFinished, setIntroFinished] = useState(false);
  const [selectionNotice, setSelectionNotice] = useState("");

  const [internalSelectedIds, setInternalSelectedIds] = useState<string[]>(() =>
    selectedSeatId ? [selectedSeatId] : []
  );

  useEffect(() => {
    if (selectedSeatIds !== undefined) return;

    if (!selectedSeatId) {
      setInternalSelectedIds([]);
      return;
    }

    setInternalSelectedIds((prev) =>
      prev.includes(selectedSeatId) ? prev : [...prev, selectedSeatId]
    );
  }, [selectedSeatId, selectedSeatIds]);

  const activeSelectedIds = selectedSeatIds ?? internalSelectedIds;

  const selectedSeatIdsSet = useMemo(
    () => new Set(activeSelectedIds),
    [activeSelectedIds]
  );

  const selectedSeatsList = useMemo(() => {
    const seatMap = new Map(elevatedSeats.map((s) => [s.id, s]));

    return activeSelectedIds
      .map((id) => seatMap.get(id))
      .filter((s): s is SeatInfo => Boolean(s));
  }, [elevatedSeats, activeSelectedIds]);

  const totalSelectedPrice = useMemo(
    () => selectedSeatsList.reduce((sum, s) => sum + s.price, 0),
    [selectedSeatsList]
  );

  const pointer = useRef({
    active: false,
    x: 0,
    y: 0,
    button: 0,
  });

  const dragRef = useRef({ moved: false });

  const previewSeat = useMemo(
    () =>
      previewSeatId
        ? elevatedSeats.find((seat) => seat.id === previewSeatId) ?? null
        : null,
    [elevatedSeats, previewSeatId]
  );

  const focusedSeat = useMemo(() => {
    if (selectedSeatsList.length === 0) return null;

    if (selectedSeatId && selectedSeatIdsSet.has(selectedSeatId)) {
      return (
        selectedSeatsList.find((s) => s.id === selectedSeatId) ??
        selectedSeatsList[selectedSeatsList.length - 1]
      );
    }

    return selectedSeatsList[selectedSeatsList.length - 1];
  }, [selectedSeatsList, selectedSeatId, selectedSeatIdsSet]);

  const startTransition = useCallback(
    (position: THREE.Vector3, target: THREE.Vector3) => {
      const state = motion.current;

      state.intro = false;
      state.transition = true;
      state.transitionTime = 0;
      state.transitionDuration = SEAT_TRANSITION_DURATION;

      state.fromPosition.copy(state.position);
      state.fromTarget.copy(state.lookAt);

      state.toPosition.copy(position);
      state.toTarget.copy(target);

      state.targetPosition.copy(state.position);

      state.velocity.set(0, 0, 0);
      state.input.set(0, 0);
      state.angular.set(0, 0);

      pointer.current.active = false;
      setIntroFinished(true);
    },
    []
  );

  const prevPreviewSeatIdRef = useRef<string | null>(previewSeatId);
  const prevActiveLevelRef = useRef<SeatLevel>(activeLevel);

  useEffect(() => {
    const levelChanged = prevActiveLevelRef.current !== activeLevel;
    prevActiveLevelRef.current = activeLevel;

    if (motion.current.intro || levelChanged) {
      prevPreviewSeatIdRef.current = previewSeatId;
      return;
    }

    if (prevPreviewSeatIdRef.current === previewSeatId) return;

    prevPreviewSeatIdRef.current = previewSeatId;

    if (previewSeat) {
      startTransition(
        new THREE.Vector3(
          ...getSeatCameraPosition(previewSeat, 1.54, -0.08)
        ),
        new THREE.Vector3(...getSeatCameraTarget(previewSeat))
      );
    } else {
      const overview = getLevelOverview(activeLevel, elevatedSeats, mainFloorArea);
      startTransition(overview.position, overview.target);
    }
  }, [previewSeat, previewSeatId, activeLevel, mainFloorArea, startTransition, elevatedSeats]);

  const handleIntroComplete = useCallback(() => {
    setIntroFinished(true);
  }, []);

  const resetView = useCallback(() => {
    const overview = getLevelOverview("Main Floor", elevatedSeats, mainFloorArea);
    startTransition(overview.position, overview.target);
  }, [mainFloorArea, startTransition, elevatedSeats]);

  const handleSelectLevel = useCallback(
    (tier: SeatLevel) => {
      onChangeLevel?.(tier);
    },
    [onChangeLevel]
  );

  const handleSelectMainFloorArea = useCallback((area: "front" | "back") => {
    setMainFloorArea(area);
    if (activeLevel !== "Main Floor") onChangeLevel?.("Main Floor");
    const overview = getLevelOverview("Main Floor", elevatedSeats, area);
    startTransition(overview.position, overview.target);
  }, [activeLevel, onChangeLevel, elevatedSeats, startTransition]);

  const handleToggleSeat = useCallback(
    (seat: SeatInfo) => {
      const exists = selectedSeatIdsSet.has(seat.id);

      if (!exists && activeSelectedIds.length >= 8) {
        setSelectionNotice("You can select a maximum of 8 seats per booking.");
        return;
      }

      setSelectionNotice("");
      if (seat.level !== activeLevel) onChangeLevel?.(seat.level);

      if (onToggleSeat) {
        onToggleSeat(seat);
        return;
      }

      if (selectedSeatIds === undefined) {
        setInternalSelectedIds((prev) =>
          exists ? prev.filter((id) => id !== seat.id) : [...prev, seat.id]
        );
      }

      if (exists) {
        onRemoveSeat?.(seat.id);
        if (previewSeatId === seat.id || (selectedSeatId === seat.id && selectedSeatsList.length <= 1)) {
          onClearSelection?.();
        }
      } else {
        onSelectSeat(seat);
      }
    },
    [
      onToggleSeat,
      onChangeLevel,
      activeLevel,
      selectedSeatIdsSet,
      activeSelectedIds.length,
      selectedSeatIds,
      previewSeatId,
      onRemoveSeat,
      selectedSeatId,
      selectedSeatsList.length,
      onClearSelection,
      onSelectSeat,
    ]
  );

  const handleRemoveSingleSeat = useCallback(
    (seatId: string) => {
      if (selectedSeatIds === undefined) {
        setInternalSelectedIds((prev) => prev.filter((id) => id !== seatId));
      }

      onRemoveSeat?.(seatId);

      if (previewSeatId === seatId || selectedSeatsList.length <= 1) {
        onClearSelection?.();
      }
    },
    [selectedSeatIds, onRemoveSeat, selectedSeatsList.length, previewSeatId, onClearSelection]
  );

  const handleClearAllSeats = useCallback(() => {
    if (selectedSeatIds === undefined) {
      setInternalSelectedIds([]);
    }
    setSelectionNotice("");
    onClearSelection?.();
  }, [selectedSeatIds, onClearSelection]);

  const handleAddSelectedToCart = useCallback(() => {
    if (selectedSeatsList.length === 0) return;

    if (onAddMultipleToCart) {
      onAddMultipleToCart(selectedSeatsList);
    } else if (onAddToCart) {
      selectedSeatsList.forEach((seat) => onAddToCart(seat));
    }
  }, [selectedSeatsList, onAddMultipleToCart, onAddToCart]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (
        previewSeat ||
        motion.current.intro ||
        motion.current.transition
      ) {
        return;
      }

      const map: Record<string, [number, number]> = {
        w: [0, 1],
        arrowup: [0, 1],
        s: [0, -1],
        arrowdown: [0, -1],
        a: [-1, 0],
        arrowleft: [-1, 0],
        d: [1, 0],
        arrowright: [1, 0],
      };

      const key = event.key.toLowerCase();

      if (map[key]) {
        event.preventDefault();
        motion.current.input.set(...map[key]);
      }

      if (key === "r") resetView();
    };

    const up = (event: KeyboardEvent) => {
      if (
        [
          "w",
          "a",
          "s",
          "d",
          "arrowup",
          "arrowdown",
          "arrowleft",
          "arrowright",
        ].includes(event.key.toLowerCase())
      ) {
        motion.current.input.set(0, 0);
      }
    };

    const blur = () => {
      motion.current.input.set(0, 0);
    };

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);

    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [previewSeat, resetView]);

  const handlePointerDown = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (
      motion.current.intro ||
      motion.current.transition ||
      (event.button !== 0 && event.button !== 2)
    ) {
      return;
    }

    const target = event.target as HTMLElement;

    if (
      target.closest(
        "button, .seat-info-overlay, .immersive-topbar, .music-toggle-btn, .mobile-movement-controls"
      )
    ) {
      return;
    }

    pointer.current = {
      active: true,
      x: event.clientX,
      y: event.clientY,
      button: event.button,
    };

    dragRef.current.moved = false;
  };

  const handlePointerMove = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    const drag = pointer.current;

    if (
      !drag.active ||
      motion.current.intro ||
      motion.current.transition
    ) {
      return;
    }

    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;

    if (Math.abs(dx) + Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }

    drag.x = event.clientX;
    drag.y = event.clientY;

    const state = motion.current;
    const bounds = getCameraBounds(elevatedSeats, activeLevel);

    if (previewSeat) {
      state.targetYaw = THREE.MathUtils.clamp(
        state.targetYaw - dx * 0.006,
        -Math.PI * 0.72,
        Math.PI * 0.72
      );
      state.targetPitch = THREE.MathUtils.clamp(
        state.targetPitch + dy * 0.0028,
        -0.32,
        0.38
      );
      return;
    }

    if (drag.button === 2) {
      state.targetPosition.x = THREE.MathUtils.clamp(
        state.targetPosition.x - dx * 0.024,
        bounds.minX,
        bounds.maxX
      );

      state.targetPosition.z = THREE.MathUtils.clamp(
        state.targetPosition.z + dy * 0.024,
        bounds.minZ,
        bounds.maxZ
      );

      state.targetPosition.y = getTierCameraHeight(
        elevatedSeats,
        activeLevel,
        state.targetPosition.z,
        1.72,
        state.targetPosition.x
      );
    } else {
      state.targetYaw -= dx * 0.007;

      state.targetPitch = THREE.MathUtils.clamp(
        state.targetPitch + dy * 0.0032,
        -0.5,
        0.5
      );
    }
  };

  const handlePointerUp = () => {
    pointer.current.active = false;

    window.setTimeout(() => {
      dragRef.current.moved = false;
    }, 0);
  };

  const handleWheel = (
    event: React.WheelEvent<HTMLDivElement>
  ) => {
    if (
      motion.current.intro ||
      motion.current.transition
    ) {
      return;
    }

    if (previewSeat) return;
    event.preventDefault();

    const state = motion.current;
    const forward = forwardFromAngles(state.targetYaw, 0);

    const distance = THREE.MathUtils.clamp(
      event.deltaY * 0.0020,
      -0.65,
      0.65
    );

    state.targetPosition.addScaledVector(forward, -distance);

    const bounds = getCameraBounds(elevatedSeats, activeLevel);
    state.targetPosition.x = THREE.MathUtils.clamp(
      state.targetPosition.x,
      bounds.minX,
      bounds.maxX
    );

    state.targetPosition.z = THREE.MathUtils.clamp(
      state.targetPosition.z,
      bounds.minZ,
      bounds.maxZ
    );

    state.targetPosition.y = getTierCameraHeight(
      elevatedSeats,
      activeLevel,
      state.targetPosition.z,
      1.72,
      state.targetPosition.x
    );
  };

  return (
    <div
      className="auditorium-viewport auditorium-viewport--immersive"
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        touchAction: "none",
      }}
    >
      <style>{`
        .mobile-movement-controls {
          display: none !important;
        }
        @media (max-width: 768px) {
          .mobile-movement-controls {
            display: flex !important;
          }
        }
      `}</style>

      {onChangePerformance && (
        <button
          type="button"
          className="change-performance-corner-btn"
          onClick={onChangePerformance}
        >
          <span aria-hidden="true">←</span> Change performance
        </button>
      )}

      <button
        type="button"
        className="music-toggle-btn"
        onClick={toggleMusic}
        aria-label={isMusicOn ? "Stop background music" : "Start background music"}
        aria-pressed={isMusicOn}
        title={isMusicOn ? "Stop background music" : "Start background music"}
        style={{
          position: "absolute",
          top: "25px",
          left: onChangePerformance ? "218px" : "18px",
          zIndex: 99999,
          minWidth: "132px",
          height: "42px",
          padding: "0 16px",
          gap: "8px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: "999px",
          border: "1px solid rgba(213, 173, 107, 0.48)",
          background: isMusicOn ? "linear-gradient(145deg, rgba(73, 49, 60, 0.98), rgba(24, 22, 29, 0.98))" : "linear-gradient(145deg, rgba(35, 35, 42, 0.98), rgba(18, 18, 24, 0.98))",
          color: "#e5c28a",
          cursor: "pointer",
          pointerEvents: "auto",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          boxShadow: "0 5px 18px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
        }}
      >
        {!isMusicOn ? (
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M11 5L6 9H3V15H6L11 19V5Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M17 9L22 15M22 9L17 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M11 5L6 9H3V15H6L11 19V5Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M15.5 8.5C16.45 9.45 17 10.68 17 12C17 13.32 16.45 14.55 15.5 15.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M18.5 5.5C20.16 7.16 21 9.45 21 12C21 14.55 20.16 16.84 18.5 18.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        )}
        <span style={{ fontSize: "10px", fontWeight: 800, letterSpacing: "0.8px" }}>
          SOUND {isMusicOn ? "ON" : "OFF"}
        </span>
      </button>

      <Canvas
        frameloop="always"
        dpr={1}
        camera={{
          position: [INTRO_START.x, INTRO_START.y, INTRO_START.z],
          fov: 62,
          near: 0.08,
          far: 200,
        }}
        gl={{
          antialias: false,
          alpha: false,
          powerPreference: "high-performance",
        }}
      >
        <color attach="background" args={["#211a20"]} />
        <fog attach="fog" args={["#211a20", 82, 145]} />
        <Lights />
        <AuditoriumShell />
        <RowDecks seats={elevatedSeats} />
        <BalconyStructure seats={elevatedSeats} />
        <Stage />
        <SeatInstances
          seats={visibleSeats}
          activeLevel={activeLevel}
          mainFloorArea={mainFloorArea}
          selectedSeatIdsSet={selectedSeatIdsSet}
          onToggleSeat={handleToggleSeat}
          dragRef={dragRef}
        />
        <CameraRig
          motion={motion}
          seats={elevatedSeats}
          activeLevel={activeLevel}
          mainFloorArea={mainFloorArea}
          previewSeat={previewSeat}
          onIntroComplete={handleIntroComplete}
        />
      </Canvas>

      {!introFinished && (
        <div className="intro-label">
          <strong>WELCOME TO THE AUDITORIUM</strong>
          <span>Preparing your experience…</span>
        </div>
      )}

      <div
        className="immersive-topbar"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          padding: "10px 16px",
          background: "rgba(30, 24, 30, 0.92)",
          backdropFilter: "blur(10px)",
          borderBottom: "1px solid rgba(213, 173, 107, 0.25)",
          zIndex: 900,
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span className="immersive-kicker" style={{ fontSize: "10px", color: "#d5ad6b", letterSpacing: "1px" }}>
            SOUTHERN ALBERTA JUBILEE AUDITORIUM
          </span>
          <strong style={{ fontSize: "14px", color: "#fff" }}>3D SEAT EXPERIENCE</strong>
        </div>

        <div className="immersive-tier" style={{ fontSize: "12px", color: "#f2c66d", fontWeight: 700 }}>
          {activeLevel.toUpperCase()}
        </div>

        <div className="immersive-level-switcher" style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {([
            { label: "Main Floor Front", level: "Main Floor" as SeatLevel, active: activeLevel === "Main Floor" && mainFloorArea === "front", action: () => handleSelectMainFloorArea("front") },
            { label: "Main Floor Back", level: "Main Floor" as SeatLevel, active: activeLevel === "Main Floor" && mainFloorArea === "back", action: () => handleSelectMainFloorArea("back") },
            { label: "First Balcony", level: "First Balcony" as SeatLevel, active: activeLevel === "First Balcony", action: () => handleSelectLevel("First Balcony") },
            { label: "Second Balcony", level: "Second Balcony" as SeatLevel, active: activeLevel === "Second Balcony", action: () => handleSelectLevel("Second Balcony") },
          ]).map((tier) => (
            <button
              key={tier.label}
              type="button"
              className={tier.active ? "active" : ""}
              onClick={tier.action}
              style={{
                background: tier.active ? "rgba(213, 173, 107, 0.25)" : "rgba(255, 255, 255, 0.06)",
                border: "1px solid rgba(213, 173, 107, 0.35)",
                color: "#fff",
                padding: "5px 10px",
                borderRadius: "6px",
                fontSize: "11px",
                cursor: "pointer",
              }}
            >
              {tier.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="immersive-reset"
          onClick={resetView}
          style={{
            background: "transparent",
            border: "1px solid rgba(255, 255, 255, 0.2)",
            color: "#ccc",
            padding: "5px 10px",
            borderRadius: "6px",
            fontSize: "11px",
            cursor: "pointer",
          }}
        >
          RESET VIEW
        </button>
      </div>

      <div
        className="mobile-movement-controls"
        style={{
          position: "absolute",
          bottom: "16px",
          left: "16px",
          zIndex: 950,
          flexDirection: "column",
          alignItems: "center",
          gap: "4px",
          background: "rgba(24, 20, 26, 0.75)",
          padding: "10px",
          borderRadius: "16px",
          backdropFilter: "blur(8px)",
          border: "1px solid rgba(213, 173, 107, 0.3)",
        }}
      >
        <span style={{ fontSize: "10px", color: "#d5ad6b", marginBottom: "2px", fontWeight: "bold" }}>MOVE AROUND</span>
        <button
          type="button"
          onPointerDown={() => motion.current.input.set(0, 1)}
          onPointerUp={() => motion.current.input.set(0, 0)}
          onPointerLeave={() => motion.current.input.set(0, 0)}
          style={{ width: "42px", height: "42px", background: "rgba(213, 173, 107, 0.2)", border: "1px solid #d5ad6b", borderRadius: "8px", color: "#fff", fontSize: "16px", cursor: "pointer" }}
        >
          ▲
        </button>
        <div style={{ display: "flex", gap: "24px" }}>
          <button
            type="button"
            onPointerDown={() => motion.current.input.set(-1, 0)}
            onPointerUp={() => motion.current.input.set(0, 0)}
            onPointerLeave={() => motion.current.input.set(0, 0)}
            style={{ width: "42px", height: "42px", background: "rgba(213, 173, 107, 0.2)", border: "1px solid #d5ad6b", borderRadius: "8px", color: "#fff", fontSize: "16px", cursor: "pointer" }}
          >
            ◀
          </button>
          <button
            type="button"
            onPointerDown={() => motion.current.input.set(1, 0)}
            onPointerUp={() => motion.current.input.set(0, 0)}
            onPointerLeave={() => motion.current.input.set(0, 0)}
            style={{ width: "42px", height: "42px", background: "rgba(213, 173, 107, 0.2)", border: "1px solid #d5ad6b", borderRadius: "8px", color: "#fff", fontSize: "16px", cursor: "pointer" }}
          >
            ▶
          </button>
        </div>
        <button
          type="button"
          onPointerDown={() => motion.current.input.set(0, -1)}
          onPointerUp={() => motion.current.input.set(0, 0)}
          onPointerLeave={() => motion.current.input.set(0, 0)}
          style={{ width: "42px", height: "42px", background: "rgba(213, 173, 107, 0.2)", border: "1px solid #d5ad6b", borderRadius: "8px", color: "#fff", fontSize: "16px", cursor: "pointer" }}
        >
          ▼
        </button>
      </div>

      {selectedSeatsList.length > 0 && focusedSeat && (
        <div
          className="seat-info-overlay"
          style={{
            position: "absolute",
            bottom: "16px",
            right: "16px",
            maxWidth: "360px",
            width: "calc(100% - 32px)",
            maxHeight: "calc(100vh - 140px)",
            overflowY: "auto",
            background: "rgba(35, 28, 36, 0.95)",
            backdropFilter: "blur(14px)",
            borderRadius: "14px",
            border: "1px solid rgba(213, 173, 107, 0.4)",
            padding: "16px",
            zIndex: 990,
            boxShadow: "0 10px 30px rgba(0,0,0,0.5)",
          }}
        >
          <button
            type="button"
            className="seat-info-close"
            aria-label="Clear selected seats"
            onClick={handleClearAllSeats}
            style={{
              position: "absolute",
              top: "12px",
              right: "12px",
              background: "transparent",
              border: "none",
              color: "#fff",
              fontSize: "18px",
              cursor: "pointer",
            }}
          >
            ×
          </button>

          <span className="immersive-kicker" style={{ fontSize: "10px", color: "#d5ad6b", letterSpacing: "1px" }}>
            {selectedSeatsList.length === 1
              ? "SEAT SELECTED"
              : `${selectedSeatsList.length} SEATS SELECTED`}
          </span>

          <strong className="seat-info-title" style={{ display: "block", fontSize: "16px", color: "#fff", margin: "4px 0 8px" }}>
            {selectedSeatsList.length === 1
              ? focusedSeat.id
              : `${focusedSeat.id} (+${selectedSeatsList.length - 1} more)`}
          </strong>

          <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", margin: "8px 0 4px", color: "#c9b9b7", fontSize: "10px" }}>
            <span>Choose up to 8 seats · tap a selected seat to remove it</span>
            <strong style={{ color: selectedSeatsList.length >= 8 ? "#f2a08d" : "#f2c66d" }}>{selectedSeatsList.length}/8</strong>
          </div>
          {selectionNotice && <div role="status" style={{ margin: "6px 0", padding: "8px", borderRadius: "7px", background: "rgba(190,75,75,.18)", color: "#ffb4a8", fontSize: "11px" }}>{selectionNotice}</div>}
          {selectedSeatsList.length > 0 && (
            <div
              className="selected-seats-list"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "6px",
                margin: "8px 0",
                maxHeight: "76px",
                overflowY: "auto",
              }}
            >
              {selectedSeatsList.map((seat) => (
                <button
                  key={seat.id}
                  type="button"
                  onClick={() => handleRemoveSingleSeat(seat.id)}
                  title={`Remove ${seat.id}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    padding: "3px 8px",
                    borderRadius: "999px",
                    border: "1px solid rgba(242, 198, 109, 0.45)",
                    background:
                      seat.id === focusedSeat.id
                        ? "rgba(242, 198, 109, 0.24)"
                        : "rgba(255, 255, 255, 0.08)",
                    color: "#fff",
                    fontSize: "11px",
                    cursor: "pointer",
                  }}
                >
                  <span>{seat.id}</span>
                  <strong style={{ color: "#f2c66d", fontSize: "10px" }}>₹{seat.price.toLocaleString("en-IN")}</strong>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          )}

          {SEAT_VIEW_REFERENCES[
            `${focusedSeat.level}|${focusedSeat.section}`
          ] && (
              <div className="seat-reference-wrap" style={{ margin: "10px 0" }}>
                <img
                  className="seat-reference-image"
                  src={
                    SEAT_VIEW_REFERENCES[
                    `${focusedSeat.level}|${focusedSeat.section}`
                    ]
                  }
                  alt={`Representative view from ${focusedSeat.section}, ${focusedSeat.level}`}
                  style={{ width: "100%", height: "120px", objectFit: "cover", borderRadius: "8px" }}
                />
                <span style={{ fontSize: "9px", color: "#aaa", display: "block", marginTop: "4px" }}>
                  REAL SEAT-VIEW REFERENCE · REPRESENTATIVE POSITION
                </span>
              </div>
            )}

          <div
            className="seat-info-grid"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: "8px",
              margin: "12px 0",
              fontSize: "12px",
              color: "#ddd",
            }}
          >
            <span style={{ background: "rgba(255,255,255,0.04)", padding: "6px", borderRadius: "6px" }}>
              <small style={{ display: "block", color: "#999", fontSize: "10px" }}>LEVEL</small>
              {focusedSeat.level}
            </span>

            <span style={{ background: "rgba(255,255,255,0.04)", padding: "6px", borderRadius: "6px" }}>
              <small style={{ display: "block", color: "#999", fontSize: "10px" }}>SECTION</small>
              {focusedSeat.section}
            </span>

            <span style={{ background: "rgba(255,255,255,0.04)", padding: "6px", borderRadius: "6px" }}>
              <small style={{ display: "block", color: "#999", fontSize: "10px" }}>ROW</small>
              {focusedSeat.rowLabel}
            </span>

            <span style={{ background: "rgba(255,255,255,0.04)", padding: "6px", borderRadius: "6px" }}>
              <small style={{ display: "block", color: "#999", fontSize: "10px" }}>SEAT</small>
              {focusedSeat.number}
            </span>
          </div>

          <div
            className="seat-info-price"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "12px",
              borderTop: "1px solid rgba(255,255,255,0.1)",
              paddingTop: "10px",
            }}
          >
            <span style={{ fontSize: "12px", color: "#ccc" }}>
              {selectedSeatsList.length === 1
                ? "Ticket price"
                : `Total (${selectedSeatsList.length} tickets)`}
            </span>
            <strong style={{ fontSize: "16px", color: "#f2c66d" }}>
              ₹{totalSelectedPrice.toLocaleString("en-IN")}
            </strong>
          </div>

          <button
            type="button"
            className="seat-add-cart"
            onClick={handleAddSelectedToCart}
            disabled={!onAddToCart && !onAddMultipleToCart}
            style={{
              width: "100%",
              background: "linear-gradient(135deg, #d5ad6b, #b88d44)",
              color: "#1a131a",
              border: "none",
              padding: "10px",
              borderRadius: "8px",
              fontWeight: "bold",
              fontSize: "12px",
              cursor: "pointer",
            }}
          >
            {selectedSeatsList.length === 1
              ? `ADD TO CART · ₹${totalSelectedPrice.toLocaleString("en-IN")}`
              : `ADD ${selectedSeatsList.length} SEATS TO CART · ₹${totalSelectedPrice.toLocaleString("en-IN")}`}
          </button>
        </div>
      )}

      {previewSeat && (
        <div
          className="preview-chip"
          style={{
            position: "absolute",
            top: "70px",
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(213, 173, 107, 0.9)",
            color: "#1a131a",
            padding: "4px 12px",
            borderRadius: "20px",
            fontSize: "11px",
            fontWeight: "bold",
            zIndex: 900,
          }}
        >
          VIEW FROM {previewSeat.id}
        </div>
      )}
    </div>
  );
}