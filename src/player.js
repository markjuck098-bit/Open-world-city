import * as THREE from 'three';

const CAPSULE_HALF_HEIGHT = 0.5;
const CAPSULE_RADIUS = 0.36;
const CAPSULE_BOTTOM_OFFSET = CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS; // 0.86 m

const WALK_SPEED = 6.2;
const SPRINT_SPEED = 11.6;
const JUMP_VELOCITY = 7.9;
const ACCEL_GROUND = 16.0;
const ACCEL_AIR = 5.5;
const TURN_SPEED = 13.0;
const COYOTE_TIME = 0.12;
const JUMP_BUFFER_TIME = 0.13;

const PITCH_MIN = 0.12;
const PITCH_MAX = 1.05;
const BASE_FOV_LANDSCAPE = 58;
const BASE_FOV_PORTRAIT = 68;

function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(10, 18, 30, 0.42)');
  grad.addColorStop(0.55, 'rgba(10, 18, 30, 0.2)');
  grad.addColorStop(1, 'rgba(10, 18, 30, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function lerpAngle(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

function buildCharacterRig() {
  const root = new THREE.Group();
  root.name = 'PlayerCharacter';

  const disposables = [];
  const mat = (color, roughness = 0.65, metalness = 0.05) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    disposables.push(m);
    return m;
  };
  const geo = (g) => {
    disposables.push(g);
    return g;
  };

  // High-contrast outfit against colorful buildings, asphalt, and bright daylight sky
  const jacketMat = mat(0x1f2e45, 0.62, 0.06); // crisp navy bomber jacket
  const stripeMat = mat(0xf5b027, 0.5, 0.08); // amber-gold stripe accent
  const sleeveMat = mat(0xf1f5f9, 0.68, 0.02); // crisp white varsity sleeves
  const pantsMat = mat(0x2d3f59, 0.78, 0.02); // dark denim jeans
  const shoeMat = mat(0xffffff, 0.58, 0.05); // white sneakers
  const soleMat = mat(0x1e293b, 0.9, 0.0);
  const skinMat = mat(0xe6b58f, 0.68, 0.02);
  const hairMat = mat(0x2a1f1b, 0.85, 0.02);
  const shadesMat = mat(0x0f172a, 0.2, 0.65);
  const packMat = mat(0x334155, 0.75, 0.08);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0;
  root.add(bodyPivot);

  // Torso
  const torso = new THREE.Mesh(geo(new THREE.BoxGeometry(0.48, 0.58, 0.28)), jacketMat);
  torso.position.y = 1.13;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Golden varsity chest & back stripe
  const stripe = new THREE.Mesh(geo(new THREE.BoxGeometry(0.5, 0.1, 0.3)), stripeMat);
  stripe.position.y = 1.18;
  bodyPivot.add(stripe);

  // Waist belt
  const belt = new THREE.Mesh(geo(new THREE.BoxGeometry(0.47, 0.07, 0.27)), soleMat);
  belt.position.y = 0.86;
  bodyPivot.add(belt);

  // Stylish compact backpack on -Z side so forward facing reads clearly from chase cam
  const pack = new THREE.Mesh(geo(new THREE.BoxGeometry(0.32, 0.36, 0.15)), packMat);
  pack.position.set(0, 1.15, -0.2);
  pack.castShadow = true;
  bodyPivot.add(pack);

  const packAccent = new THREE.Mesh(geo(new THREE.BoxGeometry(0.22, 0.06, 0.04)), stripeMat);
  packAccent.position.set(0, 1.24, -0.28);
  bodyPivot.add(packAccent);

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.44, 0);
  bodyPivot.add(headPivot);

  const neck = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.08, 0.09, 0.1, 8)), skinMat);
  neck.position.y = 0.03;
  headPivot.add(neck);

  const head = new THREE.Mesh(geo(new THREE.BoxGeometry(0.32, 0.34, 0.31)), skinMat);
  head.position.y = 0.22;
  head.castShadow = true;
  headPivot.add(head);

  const hairTop = new THREE.Mesh(geo(new THREE.BoxGeometry(0.34, 0.12, 0.34)), hairMat);
  hairTop.position.set(0, 0.38, -0.01);
  hairTop.castShadow = true;
  headPivot.add(hairTop);

  const hairBack = new THREE.Mesh(geo(new THREE.BoxGeometry(0.33, 0.2, 0.1)), hairMat);
  hairBack.position.set(0, 0.26, -0.13);
  headPivot.add(hairBack);

  // Sunglasses facing +Z forward
  const shades = new THREE.Mesh(geo(new THREE.BoxGeometry(0.28, 0.08, 0.05)), shadesMat);
  shades.position.set(0, 0.23, 0.155);
  headPivot.add(shades);

  // Arms
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.33, 1.35, 0);
    const upper = new THREE.Mesh(geo(new THREE.BoxGeometry(0.15, 0.34, 0.16)), sleeveMat);
    upper.position.y = -0.16;
    upper.castShadow = true;
    pivot.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.32;
    pivot.add(elbow);

    const forearm = new THREE.Mesh(geo(new THREE.BoxGeometry(0.13, 0.22, 0.14)), skinMat);
    forearm.position.y = -0.1;
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Mesh(geo(new THREE.BoxGeometry(0.11, 0.1, 0.12)), skinMat);
    hand.position.y = -0.24;
    elbow.add(hand);

    bodyPivot.add(pivot);
    return { pivot, elbow };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Legs
  const makeLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.13, 0.83, 0);

    const thigh = new THREE.Mesh(geo(new THREE.BoxGeometry(0.18, 0.38, 0.19)), pantsMat);
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    pivot.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.38;
    pivot.add(knee);

    const shin = new THREE.Mesh(geo(new THREE.BoxGeometry(0.16, 0.34, 0.17)), pantsMat);
    shin.position.y = -0.17;
    shin.castShadow = true;
    knee.add(shin);

    // Sneaker pointing forward (+Z)
    const shoe = new THREE.Mesh(geo(new THREE.BoxGeometry(0.17, 0.1, 0.27)), shoeMat);
    shoe.position.set(0, -0.38, 0.045);
    shoe.castShadow = true;
    knee.add(shoe);

    const sole = new THREE.Mesh(geo(new THREE.BoxGeometry(0.18, 0.035, 0.28)), soleMat);
    sole.position.set(0, -0.435, 0.045);
    knee.add(sole);

    bodyPivot.add(pivot);
    return { pivot, knee };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  return {
    root,
    bodyPivot,
    headPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    disposables,
  };
}

export function createPlayer(scene, world, RAPIER, camera, spawnPosition) {
  const rig = buildCharacterRig();
  scene.add(rig.root);

  // Soft contact blob shadow projected beneath player for crisp jump legibility on mobile
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1.4, 1.4);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  });
  const blobShadow = new THREE.Mesh(shadowGeo, shadowMat);
  blobShadow.position.set(spawnPosition.x, 0.03, spawnPosition.z);
  scene.add(blobShadow);

  // Dynamic physics capsule rigid body
  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(spawnPosition.x, spawnPosition.y, spawnPosition.z)
    .lockRotations()
    .setLinearDamping(0.25)
    .setCanSleep(false);
  const rigidBody = world.createRigidBody(bodyDesc);

  const colliderDesc = RAPIER.ColliderDesc.capsule(CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS)
    .setFriction(0.0)
    .setRestitution(0.0)
    .setDensity(1.0);
  const collider = world.createCollider(colliderDesc, rigidBody);

  // State
  let facingYaw = Math.PI; // start facing -Z down the downtown boulevard
  let camYaw = 0; // camera sits at +Z looking -Z
  let camPitch = 0.28;
  let currentFov = camera.fov;

  let isGrounded = false;
  let wasGrounded = false;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let walkCycle = 0;
  let idleTime = 0;
  let landSquash = 0;
  let horizontalSpeed = 0;
  let isSprinting = false;

  const currentCamPos = new THREE.Vector3();
  const currentLookTarget = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredLookTarget = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const rayOrigin = { x: 0, y: 0, z: 0 };
  const rayDir = { x: 0, y: -1, z: 0 };
  const camRayDir = { x: 0, y: 0, z: 1 };

  const computeBaseCameraParams = () => {
    const isPortrait = camera.aspect < 1.0;
    return {
      fov: isPortrait ? BASE_FOV_PORTRAIT : BASE_FOV_LANDSCAPE,
      distance: isPortrait ? 7.8 : 6.6,
      targetHeight: isPortrait ? 1.55 : 1.48,
    };
  };

  const snapCameraBehind = () => {
    const { fov, distance, targetHeight } = computeBaseCameraParams();
    desiredLookTarget.set(spawnPosition.x, spawnPosition.y - CAPSULE_BOTTOM_OFFSET + targetHeight, spawnPosition.z);
    const cosP = Math.cos(camPitch);
    desiredCamPos.set(
      desiredLookTarget.x + Math.sin(camYaw) * cosP * distance,
      desiredLookTarget.y + Math.sin(camPitch) * distance,
      desiredLookTarget.z + Math.cos(camYaw) * cosP * distance
    );
    currentLookTarget.copy(desiredLookTarget);
    currentCamPos.copy(desiredCamPos);
    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookTarget);
    currentFov = fov;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };

  snapCameraBehind();

  const respawn = () => {
    rigidBody.setTranslation({ x: spawnPosition.x, y: spawnPosition.y, z: spawnPosition.z }, true);
    rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    facingYaw = Math.PI;
    camYaw = 0;
    camPitch = 0.28;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
    landSquash = 0;
    snapCameraBehind();
  };

  // Fixed physics step input application (runs inside fixed timestep)
  const fixedUpdate = (dt, input) => {
    const pos = rigidBody.translation();
    const vel = rigidBody.linvel();

    // Ground probe slightly above bottom cap
    rayOrigin.x = pos.x;
    rayOrigin.y = pos.y - CAPSULE_HALF_HEIGHT + 0.08;
    rayOrigin.z = pos.z;
    const groundRay = new RAPIER.Ray(rayOrigin, rayDir);
    const maxGroundDist = CAPSULE_RADIUS + 0.22;
    const hit = world.castRay(groundRay, maxGroundDist, true, undefined, undefined, collider, rigidBody);

    wasGrounded = isGrounded;
    isGrounded = hit !== null && hit.timeOfImpact <= CAPSULE_RADIUS + 0.16 && vel.y <= 3.5;

    if (isGrounded) {
      coyoteTimer = COYOTE_TIME;
      if (!wasGrounded && vel.y < -2.2) {
        landSquash = Math.min(0.2, Math.abs(vel.y) * 0.015);
      }
    } else {
      coyoteTimer = Math.max(0, coyoteTimer - dt);
    }

    if (input.jumpPressed) {
      jumpBufferTimer = JUMP_BUFFER_TIME;
    } else {
      jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);
    }

    // Update contact shadow directly beneath feet
    const shadowRay = new RAPIER.Ray({ x: pos.x, y: pos.y, z: pos.z }, rayDir);
    const shadowHit = world.castRay(shadowRay, 18.0, true, undefined, undefined, collider, rigidBody);
    if (shadowHit) {
      const groundY = pos.y - shadowHit.timeOfImpact;
      const heightAbove = Math.max(0, pos.y - CAPSULE_BOTTOM_OFFSET - groundY);
      blobShadow.position.set(pos.x, groundY + 0.032, pos.z);
      const scale = Math.max(0.45, 1.0 - heightAbove * 0.08);
      blobShadow.scale.set(scale, 1, scale);
      shadowMat.opacity = Math.max(0.18, 0.88 - heightAbove * 0.12);
    }

    // Camera-relative XZ movement vectors
    const sinY = Math.sin(camYaw);
    const cosY = Math.cos(camYaw);
    const forwardX = -sinY;
    const forwardZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    // input.moveY: +1 forward (stick up / W), input.moveX: +1 right (stick right / D)
    let targetDirX = rightX * input.moveX + forwardX * input.moveY;
    let targetDirZ = rightZ * input.moveX + forwardZ * input.moveY;
    const mag = Math.hypot(targetDirX, targetDirZ);
    const clampedMag = Math.min(1, mag);
    if (mag > 0.0001) {
      targetDirX /= mag;
      targetDirZ /= mag;
    }

    isSprinting = input.sprint && clampedMag > 0.15;
    const maxSpeed = isSprinting ? SPRINT_SPEED : WALK_SPEED;
    const targetVx = targetDirX * maxSpeed * clampedMag;
    const targetVz = targetDirZ * maxSpeed * clampedMag;

    const accel = isGrounded ? ACCEL_GROUND : ACCEL_AIR;
    const blend = 1 - Math.exp(-accel * dt);
    const newVx = vel.x + (targetVx - vel.x) * blend;
    const newVz = vel.z + (targetVz - vel.z) * blend;
    let newVy = vel.y;

    if (jumpBufferTimer > 0 && coyoteTimer > 0) {
      newVy = JUMP_VELOCITY;
      jumpBufferTimer = 0;
      coyoteTimer = 0;
      isGrounded = false;
      landSquash = -0.14; // upward stretch on takeoff
    }

    rigidBody.setLinvel({ x: newVx, y: newVy, z: newVz }, true);

    if (clampedMag > 0.08) {
      const targetYaw = Math.atan2(targetDirX, targetDirZ);
      facingYaw = lerpAngle(facingYaw, targetYaw, 1 - Math.exp(-TURN_SPEED * dt));
    }

    horizontalSpeed = Math.hypot(newVx, newVz);
    moveDir.set(newVx, newVy, newVz);

    // Safety fallback if somehow below world
    if (pos.y < -15) {
      respawn();
    }
  };

  // Per-frame visual animation & camera follow update
  const updateVisuals = (dt, lookDeltaX, lookDeltaY) => {
    const pos = rigidBody.translation();

    // Update rig transform directly from dynamic capsule
    rig.root.position.set(pos.x, pos.y - CAPSULE_BOTTOM_OFFSET, pos.z);
    rig.root.rotation.y = facingYaw;

    // Smooth landing/jump squash decay
    landSquash += (0 - landSquash) * (1 - Math.exp(-12 * dt));
    const scaleY = 1 - landSquash * 0.45;
    const scaleXZ = 1 + landSquash * 0.25;
    rig.bodyPivot.scale.set(scaleXZ, scaleY, scaleXZ);

    // Articulated limb animation
    idleTime += dt;
    const speedRatio = Math.min(1, horizontalSpeed / SPRINT_SPEED);
    const moving = horizontalSpeed > 0.35;
    const animBlend = 1 - Math.exp(-14 * dt);

    if (!isGrounded) {
      // Airborne jump / fall pose
      const airborneBlend = 1 - Math.exp(-10 * dt);
      const rising = moveDir.y > 0.2;
      rig.leftLeg.pivot.rotation.x += ((rising ? -0.58 : -0.25) - rig.leftLeg.pivot.rotation.x) * airborneBlend;
      rig.rightLeg.pivot.rotation.x += ((rising ? 0.42 : 0.28) - rig.rightLeg.pivot.rotation.x) * airborneBlend;
      rig.leftLeg.knee.rotation.x += ((rising ? 0.55 : 0.22) - rig.leftLeg.knee.rotation.x) * airborneBlend;
      rig.rightLeg.knee.rotation.x += ((rising ? 0.32 : 0.38) - rig.rightLeg.knee.rotation.x) * airborneBlend;

      rig.leftArm.pivot.rotation.x += (-0.65 - rig.leftArm.pivot.rotation.x) * airborneBlend;
      rig.rightArm.pivot.rotation.x += (-0.5 - rig.rightArm.pivot.rotation.x) * airborneBlend;
      rig.leftArm.pivot.rotation.z += (-0.28 - rig.leftArm.pivot.rotation.z) * airborneBlend;
      rig.rightArm.pivot.rotation.z += (0.28 - rig.rightArm.pivot.rotation.z) * airborneBlend;
      rig.leftArm.elbow.rotation.x += (-0.35 - rig.leftArm.elbow.rotation.x) * airborneBlend;
      rig.rightArm.elbow.rotation.x += (-0.35 - rig.rightArm.elbow.rotation.x) * airborneBlend;

      rig.bodyPivot.rotation.x += (0.12 - rig.bodyPivot.rotation.x) * airborneBlend;
      rig.bodyPivot.position.y += (0 - rig.bodyPivot.position.y) * airborneBlend;
    } else if (moving) {
      // Walk / Sprint cycle scaled by actual horizontal velocity
      const freq = isSprinting ? 12.2 : 8.2;
      walkCycle += dt * freq * Math.max(0.45, speedRatio * (isSprinting ? 1.1 : 1.45));
      const sinC = Math.sin(walkCycle);
      const legSwing = isSprinting ? 0.92 : 0.62 * Math.min(1, horizontalSpeed / WALK_SPEED);
      const armSwing = isSprinting ? 1.05 : 0.68 * Math.min(1, horizontalSpeed / WALK_SPEED);
      const bounce = Math.abs(Math.cos(walkCycle)) * (isSprinting ? 0.085 : 0.042);
      const lean = isSprinting ? 0.16 : 0.06;

      rig.leftLeg.pivot.rotation.x = sinC * legSwing;
      rig.rightLeg.pivot.rotation.x = -sinC * legSwing;
      rig.leftLeg.knee.rotation.x = Math.max(0, -sinC) * (isSprinting ? 0.85 : 0.45);
      rig.rightLeg.knee.rotation.x = Math.max(0, sinC) * (isSprinting ? 0.85 : 0.45);

      rig.leftArm.pivot.rotation.x = -sinC * armSwing;
      rig.rightArm.pivot.rotation.x = sinC * armSwing;
      rig.leftArm.pivot.rotation.z += (-0.06 - rig.leftArm.pivot.rotation.z) * animBlend;
      rig.rightArm.pivot.rotation.z += (0.06 - rig.rightArm.pivot.rotation.z) * animBlend;
      rig.leftArm.elbow.rotation.x = isSprinting ? -0.68 - Math.max(0, -sinC) * 0.25 : -0.22;
      rig.rightArm.elbow.rotation.x = isSprinting ? -0.68 - Math.max(0, sinC) * 0.25 : -0.22;

      rig.bodyPivot.rotation.x += (lean - rig.bodyPivot.rotation.x) * animBlend;
      rig.bodyPivot.rotation.y = sinC * (isSprinting ? 0.09 : 0.05);
      rig.bodyPivot.position.y += (bounce - rig.bodyPivot.position.y) * animBlend;
      rig.headPivot.rotation.x += (-lean * 0.5 - rig.headPivot.rotation.x) * animBlend;
    } else {
      // Idle breathing pose
      const breath = Math.sin(idleTime * 2.1);
      rig.leftLeg.pivot.rotation.x += (0 - rig.leftLeg.pivot.rotation.x) * animBlend;
      rig.rightLeg.pivot.rotation.x += (0 - rig.rightLeg.pivot.rotation.x) * animBlend;
      rig.leftLeg.knee.rotation.x += (0 - rig.leftLeg.knee.rotation.x) * animBlend;
      rig.rightLeg.knee.rotation.x += (0 - rig.rightLeg.knee.rotation.x) * animBlend;

      rig.leftArm.pivot.rotation.x += (breath * 0.035 - rig.leftArm.pivot.rotation.x) * animBlend;
      rig.rightArm.pivot.rotation.x += (-breath * 0.035 - rig.rightArm.pivot.rotation.x) * animBlend;
      rig.leftArm.pivot.rotation.z += (-0.08 - rig.leftArm.pivot.rotation.z) * animBlend;
      rig.rightArm.pivot.rotation.z += (0.08 - rig.rightArm.pivot.rotation.z) * animBlend;
      rig.leftArm.elbow.rotation.x += (-0.08 - rig.leftArm.elbow.rotation.x) * animBlend;
      rig.rightArm.elbow.rotation.x += (-0.08 - rig.rightArm.elbow.rotation.x) * animBlend;

      rig.bodyPivot.rotation.x += (0 - rig.bodyPivot.rotation.x) * animBlend;
      rig.bodyPivot.rotation.y += (0 - rig.bodyPivot.rotation.y) * animBlend;
      rig.bodyPivot.position.y += (breath * 0.015 - rig.bodyPivot.position.y) * animBlend;
      rig.headPivot.rotation.x += (0 - rig.headPivot.rotation.x) * animBlend;
    }

    // Apply look drag deltas
    camYaw -= lookDeltaX;
    camPitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, camPitch + lookDeltaY));

    // Smooth third-person orbit camera with portrait/landscape adaptation & wall collision
    const { fov, distance, targetHeight } = computeBaseCameraParams();
    desiredLookTarget.set(pos.x, pos.y - CAPSULE_BOTTOM_OFFSET + targetHeight, pos.z);

    const cosP = Math.cos(camPitch);
    const offsetX = Math.sin(camYaw) * cosP;
    const offsetY = Math.sin(camPitch);
    const offsetZ = Math.cos(camYaw) * cosP;

    camRayDir.x = offsetX;
    camRayDir.y = offsetY;
    camRayDir.z = offsetZ;
    const camRay = new RAPIER.Ray(
      { x: desiredLookTarget.x, y: desiredLookTarget.y, z: desiredLookTarget.z },
      camRayDir
    );
    const camHit = world.castRay(camRay, distance, true, undefined, undefined, collider, rigidBody);
    const safeDist = camHit ? Math.max(1.35, camHit.timeOfImpact - 0.35) : distance;

    desiredCamPos.set(
      desiredLookTarget.x + offsetX * safeDist,
      Math.max(0.65, desiredLookTarget.y + offsetY * safeDist),
      desiredLookTarget.z + offsetZ * safeDist
    );

    const followAlpha = 1 - Math.exp(-11.5 * dt);
    const lookAlpha = 1 - Math.exp(-15.0 * dt);
    currentCamPos.lerp(desiredCamPos, followAlpha);
    currentLookTarget.lerp(desiredLookTarget, lookAlpha);

    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookTarget);

    // Dynamic sprint FOV boost
    const targetFov = fov + (isSprinting ? 5.5 : 0);
    if (Math.abs(targetFov - currentFov) > 0.05) {
      currentFov += (targetFov - currentFov) * (1 - Math.exp(-7.5 * dt));
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
    }
  };

  const getTelemetry = () => {
    const pos = rigidBody.translation();
    // Compass heading of camera forward vector
    const fwdX = -Math.sin(camYaw);
    const fwdZ = -Math.cos(camYaw);
    const deg = ((Math.atan2(fwdX, -fwdZ) * 180) / Math.PI + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const heading = dirs[Math.round(deg / 45) % 8];

    return {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      speed: horizontalSpeed,
      grounded: isGrounded,
      sprinting: isSprinting,
      camYaw,
      camPitch,
      heading,
    };
  };

  return {
    mesh: rig.root,
    fixedUpdate,
    updateVisuals,
    respawn,
    getTelemetry,
    dispose() {
      scene.remove(rig.root);
      scene.remove(blobShadow);
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      for (const item of rig.disposables) {
        item.dispose();
      }
    },
  };
}
