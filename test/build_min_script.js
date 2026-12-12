// 重新生成 global_script.min.js
// 修改 global_script.js 后必须执行：npm run build:min
// 否则 test:min-script 会失败（CI 也会挂）
const fs = require('node:fs')
const path = require('node:path')
const { minify } = require('../generator/node_modules/terser')

const rootDirectory = path.resolve(__dirname, '..')
const readablePath = path.join(rootDirectory, 'global_script.js')
const minifiedPath = path.join(rootDirectory, 'global_script.min.js')

async function run() {
    const readableSource = fs.readFileSync(readablePath, 'utf8')
    const result = await minify(readableSource, {
        compress: true,
        mangle: true,
        format: { comments: /@clash-override-generator/ },
    })

    if (!result.code) {
        throw new Error('压缩失败：terser 未返回结果')
    }

    fs.writeFileSync(minifiedPath, result.code)
    console.log(
        `已生成 global_script.min.js：${Buffer.byteLength(result.code)} 字节` +
        `（源文件 ${Buffer.byteLength(readableSource)} 字节）`,
    )
}

run().catch((error) => {
    console.error(error)
    process.exitCode = 1
})