{
    description = "Tiny, performant, native Discord client written in Rust (egui/wgpu)";

    inputs = {
        # Nixpkgs 26.11 dropped x86_64-darwin, which this flake still supports.
        nixpkgs.url = "github:nixos/nixpkgs?ref=nixos-26.05";
        flake-parts = {
            url = "github:hercules-ci/flake-parts";
            inputs.nixpkgs-lib.follows = "nixpkgs";
        };
    };

    outputs = inputs @ {
        self,
        nixpkgs,
        flake-parts,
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
            }: {
                packages.serein = pkgs.callPackage ./packaging/nix/package.nix {};
                packages.default = config.packages.serein;

                devShells.default = pkgs.mkShell {
                    name = "serein-dev";

                    inputsFrom = [config.packages.serein];
                };
            };
        };
}
