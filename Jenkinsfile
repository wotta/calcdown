// For a Multibranch Pipeline. Needs the Docker Pipeline plugin, and an x64 Linux agent that can use Docker.
void testAndBuild() {
  sh 'npm ci'
  sh 'npm test'
  sh 'npm run build'
}

pipeline {
  agent none
  options {
    timeout(time: 20, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }
  stages {
    stage('Checks') {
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
          steps { testAndBuild() }
        }
        stage('Website') {
          agent any
          steps { sh 'ci/check-site.sh' }
        }
      }
    }
  }
}
