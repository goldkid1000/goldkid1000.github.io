// Force every CocoaPods target to iOS 15.5+.
// AsyncStorage 1.24's podspec still declares iOS 9.0, which current
// Xcode rejects ("deployment target 9.0 ... supported range 12.0+").
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const TARGET = '15.5';
const SNIPPET = `
    # Nova: raise pod deployment targets (AsyncStorage declares 9.0)
    installer.pods_project.targets.each do |t|
      t.build_configurations.each do |c|
        if c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < ${TARGET}
          c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${TARGET}'
        end
      end
    end
`;

function withIosDeploymentTarget(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfile, 'utf8');
      if (!contents.includes('Nova: raise pod deployment targets')) {
        if (/post_install do \|installer\|/.test(contents)) {
          contents = contents.replace(
            /post_install do \|installer\|/,
            (m) => m + SNIPPET
          );
        } else {
          contents += `\npost_install do |installer|${SNIPPET}end\n`;
        }
        fs.writeFileSync(podfile, contents);
      }
      return cfg;
    },
  ]);
}

module.exports = withIosDeploymentTarget;
