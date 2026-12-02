import { mat4 } from 'gl-matrix'
import { ValueModel, type ValueModelOptions, VALUE, isSpecialValue } from 'toad.js/appkit/ValueModel'
import { deg2rad } from './algorithms/deg2rad'
import { euler2matrix } from './algorithms/euler'

export class Mat4Model extends ValueModel<mat4> {
    constructor(value?: mat4, options?: ValueModelOptions<mat4>) {
        if (value === undefined) {
            value = mat4.create()
        } else {
            value = mat4.clone(value)
        }
        super(value, options)
    }

    override resetToDefault() {
        if (this.default) {
            this.value = mat4.clone(this.default)
        } else {
            this.value = mat4.create()
        }
        this.signal.emit({ type: VALUE })
    }
    rotateX(r: number) {
        if (isSpecialValue(this._value)) {
            throw Error(`${this._value.description}`)
        }
        this.value = mat4.rotateX(mat4.create(), this._value, r)
    }
    rotateY(r: number) {
        if (isSpecialValue(this._value)) {
            throw Error(`${this._value.description}`)
        }
        this.value = mat4.rotateY(mat4.create(), this._value, r)
    }
    rotateZ(r: number) {
        if (isSpecialValue(this._value)) {
            throw Error(`${this._value.description}`)
        }
        this.value = mat4.rotateZ(mat4.create(), this._value, r)
    }
    rotateTo(x: number, y: number, z: number) {
        if (isSpecialValue(this._value)) {
            throw Error(`${this._value.description}`)
        }
        const justTranslation = mat4.clone(this._value)
        // just rotation
        justTranslation[12] = justTranslation[13] = justTranslation[14] = 0
        // inverse rotation
        mat4.invert(justTranslation, justTranslation)
        // just translation
        mat4.mul(justTranslation, justTranslation, this._value)

        const newRotation = euler2matrix(deg2rad(x), deg2rad(y), deg2rad(z))

        this.value = mat4.mul(newRotation, newRotation, justTranslation)
    }
}
