import { CircleCollider2D, ERigidBody2DType, Node, PhysicsSystem2D, RigidBody2D, Vec2 } from 'cc';
import { DefenseGame, Mountain, Point, points } from './DefenseGame';

const pixelsPerMeter = 32;
const damping = 2.35;

// Local offsets from the marked cliff and the nearest bend in the mountain road.
// Positive horizontal offsets point downhill toward the valley on either bank.
const releasePattern: Array<{ source: Point; roll: Point; radius: number; delay: number }> = [
    { source: [12, 0], roll: [-13, -9], radius: 12, delay: 0 },
    { source: [35, 1], roll: [14, 0], radius: 10, delay: 0.10 },
    { source: [-12, 0], roll: [-36, -26], radius: 10, delay: 0.16 },
    { source: [50, 9], roll: [60, 0], radius: 9, delay: 0.24 },
    { source: [20, 24], roll: [-10, -9], radius: 8, delay: 0.36 },
    { source: [65, 14], roll: [111, -46], radius: 8, delay: 0.42 },
    { source: [-22, 12], roll: [-97, -68], radius: 7, delay: 0.49 },
    { source: [29, 33], roll: [33, -16], radius: 7, delay: 0.56 },
    { source: [5, 34], roll: [-28, -20], radius: 6, delay: 0.63 },
];

interface Rock {
    node: Node;
    body: RigidBody2D;
    at: Point;
    radius: number;
    age: number;
    settled: boolean;
}

export class RockfallPhysics {
    readonly rocks: Rock[] = [];
    private releases = new Map<Mountain, { next: number; elapsed: number }>();

    constructor(private readonly parent: Node) {}

    setPaused(paused: boolean) {
        if (this.releases.size) PhysicsSystem2D.instance.enable = !paused;
    }

    get active() {
        return this.rocks.some(rock => !rock.settled);
    }

    reset() {
        for (const rock of this.rocks) rock.node.destroy();
        this.rocks.length = 0;
        this.releases.clear();
    }

    step(dt: number, game: DefenseGame) {
        for (let i = this.rocks.length - 1; i >= 0; i--) {
            const rock = this.rocks[i];
            if (rock.settled) continue;

            const previous = rock.at;
            const { x, y } = rock.node.position;
            rock.age += dt;
            rock.at = [x + 640, y + 360];
            const velocity = rock.body.linearVelocity;
            const speed = Math.hypot(velocity.x, velocity.y) * pixelsPerMeter;
            // First contact is delayed until the projected shadow and falling rock meet.
            if (rock.age >= 0.18 && speed > 7) game.crushAlong(previous, rock.at, rock.radius);

            const outsideMap = rock.at[0] < 30 || rock.at[0] > 954 || rock.at[1] < 86 || rock.at[1] > 607;
            if (!outsideMap && rock.age < 3 && (rock.age < 0.60 || speed > 7)) continue;

            if (!outsideMap && game.settleRock(rock.at, rock.radius)) {
                rock.body.type = ERigidBody2DType.Static;
                rock.settled = true;
            } else {
                rock.node.destroy();
                this.rocks.splice(i, 1);
            }
        }

        for (const mountain of game.mountains) {
            if (mountain.health > 0) continue;
            let release = this.releases.get(mountain);
            if (!release) {
                PhysicsSystem2D.instance.enable = true;
                release = { next: 0, elapsed: 0 };
                this.releases.set(mountain, release);
            }
            if (release.next === releasePattern.length) continue;
            release.elapsed += dt;
            while (release.next < releasePattern.length && releasePattern[release.next].delay <= release.elapsed) {
                this.spawn(mountain, releasePattern[release.next++]);
            }
        }
    }

    private spawn(mountain: Mountain, { source, roll, radius }: typeof releasePattern[number]) {
        const [x, y] = mountain.target;
        const bend = points[mountain.inward === 1 ? 4 : 5];
        const from: Point = [x + mountain.inward * source[0], y + source[1]];
        const toward: Point = [bend[0] + mountain.inward * roll[0], bend[1] + roll[1]];
        const node = new Node('Rock rigid body');
        node.active = false;
        node.layer = this.parent.layer;
        node.setPosition(from[0] - 640, from[1] - 360);
        this.parent.addChild(node);

        const body = node.addComponent(RigidBody2D);
        body.gravityScale = 0;
        body.linearDamping = damping;
        body.angularDamping = 1.7;
        body.bullet = true;

        const shape = node.addComponent(CircleCollider2D);
        shape.radius = radius;
        shape.friction = 0.65;
        shape.restitution = 0.35;
        node.active = true;

        body.linearVelocity = new Vec2(
            (toward[0] - from[0]) * damping / pixelsPerMeter,
            (toward[1] - from[1]) * damping / pixelsPerMeter,
        );
        body.angularVelocity = radius % 2 === 0 ? 3 : -3;
        this.rocks.push({ node, body, at: from, radius, age: 0, settled: false });
    }
}
