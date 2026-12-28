// For a Multibranch Pipeline. Needs the Docker Pipeline plugin, and an x64 Linux agent that can use Docker.
// A tag such as v0.1.0 also releases that version. README.md has the steps.
void testAndBuild() {
  sh 'npm ci'
  sh 'npm test'
  sh 'npm run build'
}

// A release that has succeeded is finished. Building its tag again then does nothing.
boolean isReleased() {
  return env.TAG_NAME && currentBuild.previousSuccessfulBuild
}

pipeline {
  agent none
  options {
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }
  stages {
    stage('Checks') {
      when { expression { !isReleased() } }
      options { timeout(time: 20, unit: 'MINUTES') }
      parallel {
        stage('Node 22') {
          agent { dockerfile { dir 'ci'; additionalBuildArgs '--build-arg NODE=22' } }
          // npm and Chrome need a home folder that they can write to.
          environment { HOME = "${WORKSPACE_TMP}" }
          steps { testAndBuild() }
        }
        stage('Node 24') {
          agent { dockerfile { dir 'ci'; additionalBuildArgs '--build-arg NODE=24' } }
          environment { HOME = "${WORKSPACE_TMP}" }
          steps {
            testAndBuild()
            // Exactly these files go to npm in a release.
            sh 'node ci/check-packages.mjs'
            stash name: 'packages', includes: 'release/*.tgz'
            archiveArtifacts artifacts: 'release/*.tgz', fingerprint: true
          }
        }
        stage('Website') {
          agent any
          steps { sh 'ci/check-site.sh' }
        }
      }
    }
    stage('Upload to npm') {
      when { beforeAgent true; tag pattern: 'v\\d+\\.\\d+\\.\\d+.*', comparator: 'REGEXP'; expression { !isReleased() } }
      options { timeout(time: 10, unit: 'MINUTES') }
      agent { dockerfile { dir 'ci'; additionalBuildArgs '--build-arg NODE=24' } }
      environment { HOME = "${WORKSPACE_TMP}" }
      steps {
        sh 'node ci/release.mjs check "$TAG_NAME"'
        sh 'rm -rf release'
        unstash 'packages'
        withCredentials([string(credentialsId: 'npm-stage-token', variable: 'NPM_TOKEN')]) {
          // Only the name of the variable is in this file. npm fills in the token itself.
          sh '''
            export NPM_CONFIG_USERCONFIG="$WORKSPACE_TMP/npmrc"
            echo '//registry.npmjs.org/:_authToken=${NPM_TOKEN}' > "$NPM_CONFIG_USERCONFIG"
            node ci/release.mjs stage
          '''
        }
      }
    }
    stage('Approve on npm') {
      when { beforeInput true; tag pattern: 'v\\d+\\.\\d+\\.\\d+.*', comparator: 'REGEXP'; expression { !isReleased() } }
      options { timeout(time: 3, unit: 'DAYS') }
      input {
        message 'Approve @calcdown/core and then @calcdown/editor on npmjs.com, under Staged Packages. Are both public?'
        ok 'Yes, check them'
      }
      steps { echo 'Approved' }
    }
    stage('Check on npm') {
      when { beforeAgent true; tag pattern: 'v\\d+\\.\\d+\\.\\d+.*', comparator: 'REGEXP'; expression { !isReleased() } }
      options { timeout(time: 15, unit: 'MINUTES') }
      agent { dockerfile { dir 'ci'; additionalBuildArgs '--build-arg NODE=24' } }
      environment { HOME = "${WORKSPACE_TMP}" }
      steps {
        sh 'npm ci'
        // npm sometimes needs a few minutes before everyone can download a new version.
        retry(5) {
          sh 'node ci/check-packages.mjs "${TAG_NAME#v}" || { sleep 60; exit 1; }'
        }
      }
    }
  }
}
