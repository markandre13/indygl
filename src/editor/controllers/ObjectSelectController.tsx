import { Mesh } from "src/nodes/Mesh"
import { IndyNode } from "src/nodes/IndyNode"
import { Controller } from "./Controller"
import { MouseButton } from "./details/MouseButton"
import { IconKey, IconMouseLeft, IconMouseMiddle } from "src/editor/viewkit/InputIcons"
import { ObjectGrabController } from "./ObjectGrabController"
import type { Context } from "src/gl/Context"
import { PICK_SIZE } from "src/gl/shaders/ShaderP3_PickPoint"
import { ObjectScaleController } from "./ObjectScaleController"
import { ObjectRotateController } from "./ObjectRotateController"

/**
 * * select object with mouse
 */
export class ObjectSelectController extends Controller {
    context: Context
    root: IndyNode
    constructor(context: Context, root: IndyNode) {
        super()
        this.context = context
        this.root = root
    }
    override keyboardInfo() {
        return <>
            <IconMouseLeft /><span>Select</span>
            <IconMouseMiddle /><span>Rotate View</span>
            <IconKey label="G" /><span>Grab</span>
            <IconKey label="R" /><span>Rotate</span>
            <IconKey label="S" /><span>Scale</span>
        </>
    }

    // Grab, Scale, Rotate
    override keydown(ev: KeyboardEvent): void {
        switch (ev.code) {
            case 'KeyG': // grab
                this.context.pushController(new ObjectGrabController(this.context, this.root))
                break
            case 'KeyS': // scale
                this.context.pushController(new ObjectScaleController(this.context, this.root))
                break
            case 'KeyR': // rotate
                this.context.pushController(new ObjectRotateController(this.context))
                break
        }
    }

    override async pointerdown(ev: PointerEvent) {
        if (ev.button !== MouseButton.LEFT) {
            return
        }

        const context = this.context
        const device = context.device
        const canvas = context.canvas

        const texview = context.getPickTextureView()
        const pickShader = context.shader.p3_idx_pick_object

        const commandEncoder = device.device!.createCommandEncoder({label: "object-select-controller"})
        const pass = commandEncoder.beginRenderPass(context.getRenderPassDescriptor(texview, [0, 0, 0, 1]))

        pass.setBindGroup(0, context.sceneUniforms.bindGroup)
        pass.setPipeline(pickShader.pipeline)

        // draw all objects, each in one color indicating it's postion within allObjects[]
        const allObjects: IndyNode[] = []
        function drawSceneGraph(node: IndyNode) {
            if (node instanceof Mesh) {
                pass.setBindGroup(1, node.modelView.bindGroup)
                pass.setVertexBuffer(0, node.points.buffer)
                pass.setIndexBuffer(node.indices.buffer, 'uint32')
                pass.drawIndexed(node.indices.length, 1, 0, 0, allObjects.length)
                allObjects.push(node)
            }
            for (const child of node.children) {
                drawSceneGraph(child)
            }
        }
        drawSceneGraph(this.root)

        pass.end()

        function roundTo(a: number, r: number) {
            return a + (r - a % r)
        }

        // copy map pick texture from GPU into CPU memory
        const bytesPerRow = roundTo(canvas.width * 4, 256)

        const readbackBuffer = device.device.createBuffer({
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
            size: bytesPerRow * canvas.height,
        })

        commandEncoder.copyTextureToBuffer(
            { texture: context.getPickTexture()!! },
            { buffer: readbackBuffer, offset: 0, bytesPerRow, rowsPerImage: canvas.height },
            { width: canvas.width, height: canvas.height }
        )

        const commandBuffer = commandEncoder.finish()
        device.device.queue.submit([commandBuffer])
        await device.device.queue.onSubmittedWorkDone()

        await readbackBuffer.mapAsync(GPUMapMode.READ)
        const data = readbackBuffer.getMappedRange()
        const rgba = new Uint8Array(data)

        //
        // find object closest to pointer position
        //
        let index: number = 0
        let distance = Number.MAX_VALUE

        let cx = Math.round(ev.offsetX)
        let cy = Math.round(ev.offsetY)

        // rectangle around (cx, cy) within bounds of pick texture
        let left = Math.max(0, cx - PICK_SIZE)
        let top = Math.max(0, cy - PICK_SIZE)
        let right = Math.min(cx + PICK_SIZE, canvas.width)
        let bottom = Math.min(cy + PICK_SIZE, canvas.height)

        for (let y = top; y < bottom; ++y) {
            for (let x = left; x < right; ++x) {
                const pickIdx = x * 4 + y * bytesPerRow
                const thisIndex = rgba[pickIdx] + (rgba[pickIdx + 1] << 8) + (rgba[pickIdx + 2] << 16)
                if (thisIndex > 0) {
                    const thisDistance = Math.sqrt(Math.pow(cx - x, 2) + Math.pow(cy - y, 2))
                    if (thisDistance < distance) {
                        distance = thisDistance
                        index = thisIndex
                    }
                }
            }
        }
        --index

        readbackBuffer.unmap()

        //
        // add to selection
        //
        if (index >= 0) {
            if (this.context.selection.isActive(allObjects[index])) {
                this.context.selection.remove(allObjects[index])
            } else {
                if (!ev.shiftKey) {
                    this.context.selection.set(allObjects[index])
                } else {
                    this.context.selection.add(allObjects[index])
                }
            }
        } else {
            if (!ev.shiftKey) {
                this.context.selection.clear()
            }
        }
        this.context.invalidate()
    }
}

