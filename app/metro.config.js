const { getDefaultConfig } = require('expo/metro-config')
const path = require('node:path')

const projectRoot = __dirname
const repoRoot = path.resolve(projectRoot, '..')
const config = getDefaultConfig(projectRoot)

// 仓库根目录的 config/ 是 Web 与原生版共享的唯一数值配置源
config.watchFolders = [repoRoot]

module.exports = config
