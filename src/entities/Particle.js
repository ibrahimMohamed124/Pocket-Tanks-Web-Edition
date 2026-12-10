// ==========================================
// PARTICLE ENTITY — Explosion debris, fire, trail dots
// ==========================================

export class Particle {
    constructor(x, y, color, size, vx = null, vy = null) {
        this.x = x;
        this.y = y;
        this.vx = vx !== null ? vx : (Math.random() - 0.5) * 10;
        this.vy = vy !== null ? vy : (Math.random() - 0.5) * 10 - 2;
        this.color = color;
        this.size = size;
        this.life = 1.0;
    }

    update(gravity) {
        this.x += this.vx;
        this.y += this.vy;
        this.vy += gravity * 0.5;
        this.life -= 0.02;
    }

    draw(ctx) {
        if (this.life <= 0) return;
        ctx.globalAlpha = this.life;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1.0;
    }
}

// Simple floating text effect
export class FloatingText {
    constructor(x, y, text, color) {
        this.x = x;
        this.y = y;
        this.text = text;
        this.color = color;
        this.age = 0;
        this.isRing = false;
        this.radius = 0;
        this.rate = 0.02;      // aging speed (lower = stays longer)
        this.rise = 30;        // how far the text floats up over its life
        this.outline = false;  // dark outline for readability
    }

    static ring(x, y, radius) {
        const ft = new FloatingText(x, y, '', '#ffaa00');
        ft.isRing = true;
        ft.radius = radius;
        return ft;
    }

    update() {
        this.age += this.rate;
    }

    draw(ctx) {
        if (this.age >= 1) return;
        ctx.globalAlpha = 1 - this.age;
        if (this.isRing) {
            ctx.strokeStyle = '#ffaa00';
            ctx.lineWidth = 4 * (1 - this.age);
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.radius * Math.sqrt(this.age), 0, Math.PI * 2);
            ctx.stroke();
        } else {
            ctx.fillStyle = this.color;
            ctx.font = 'bold 20px Arial';
            const ty = this.y - (this.age * this.rise);
            if (this.outline) {
                ctx.lineWidth = 3;
                ctx.strokeStyle = 'rgba(0,0,0,0.75)';
                ctx.strokeText(this.text, this.x - 10, ty);
            }
            ctx.fillText(this.text, this.x - 10, ty);
        }
        ctx.globalAlpha = 1.0;
    }
}
