{
    description = "Tiny, performant, native Discord client written in Rust (egui/wgpu)";

    inputs = {
        # Release 26.05 retains x86_64-darwin support; unstable has dropped it.
        # Rust 1.99.1 matches the repository's pinned toolchain and Cargo.lock MSRVs.
        nixpkgs.url = "github:nixos/nixpkgs?ref=nixos-26.05";
        rust-overlay = {
            url = "github:oxalica/rust-overlay";
            inputs.nixpkgs.follows = "nixpkgs";
        };
        flake-parts = {
            url = "github:hercules-ci/flake-parts";
            inputs.nixpkgs-lib.follows = "nixpkgs";
        };
    };

    outputs = inputs @ {
        self,
        nixpkgs,
        flake-parts,
        rust-overlay,
        ...
    }:
        flake-parts.lib.mkFlake {inherit inputs;} {
            systems = [
                "x86_64-linux"
                "aarch64-darwin"
                "x86_64-darwin"
            ];

            perSystem = {
                config,
                pkgs,
                system,
                ...
            }: let
                rustToolchain = rust-overlay.lib.mkRustBin {} pkgs;
            in {
                packages.serein = pkgs.callPackage ./packaging/nix/package.nix {
                    rustPlatform = pkgs.makeRustPlatform {
                        rustc = rustToolchain.stable."1.99.1".default;
                        cargo = rustToolchain.stable."1.99.1".default;
                        inherit (pkgs) stdenv;
                    };
                };
                packages.default = config.packages.serein;

                devShells.default = pkgs.mkShell {
                    name = "serein-dev";

                    inputsFrom = [config.packages.serein];
                };
            };
        };
}
