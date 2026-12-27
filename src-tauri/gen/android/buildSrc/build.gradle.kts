plugins {
    `kotlin-dsl`
}

gradlePlugin {
    plugins {
        create("pluginsForCoolKids") {
            id = "rust"
            implementationClass = "RustPlugin"
        }
    }
}

repositories {
    google()
    mavenCentral()
}

dependencies {
    compileOnly(gradleApi())
    // AGP also requests a Kotlin plugin here. Keep the build logic on the patched version.
    constraints {
        implementation("org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.21")
        project.file("../gradle/build-constraints.txt").readLines().forEach { implementation(it) }
    }
    implementation("com.android.tools.build:gradle:9.5.2")
}

